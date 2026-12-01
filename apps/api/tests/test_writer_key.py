"""T12.4 every AI call on the writer's own key: the per-writer client, the
stop signal, the per-key limiter, the error mapping and the key status it
records (sign-in design "T12.4"; build plan T12.4 acceptance).

The writer's inner client is always a stand-in (hard rule 1): conftest sets
`writer_client.inner_factory` to a `MockLlmClient`, and these tests swap in a
recording or failing fake where they need one.
"""

from __future__ import annotations

import anthropic
import httpx
import pytest
from hosted_helpers import (
    TEST_API_KEY,
    clear_accounts,
    give_key,
    hosted_client,
    set_hosted,
    sign_in,
)
from sqlalchemy import update

from auth import keys
from drama_manager import narrative_map_runs
from llm import writer_client
from llm.errors import LlmTimeoutError
from llm.mock import MockLlmClient
from llm.writer_client import (
    AdaptiveLimiter,
    KeyChanged,
    WriterLlmClient,
    provider_failure,
)
from schemas import ConsistencyScan
from storage.db import SessionLocal
from storage.models import ApiKeyRow, NarrativeMapRunRow, ProjectRow
from storage.seed import load_fixture, seed_envelope

PID = "proj-longpour"
WHAT_HAPPENS = "/seasons/0/episodes/0/scenes/2/whatHappens"


def _status_error(cls, status: int, *, body=None, message: str = "error"):
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    response = httpx.Response(status, request=request)
    return cls(message, response=response, body=body)


# ── The mapping table (one place) ────────────────────────────────────────


@pytest.mark.parametrize(
    ("exc", "status", "code", "key_status"),
    [
        (_status_error(anthropic.AuthenticationError, 401), 409, "API_KEY_INVALID", "invalid"),
        (
            _status_error(anthropic.APIStatusError, 402),
            409,
            "API_CREDITS_EXHAUSTED",
            "out_of_credits",
        ),
        (
            _status_error(
                anthropic.BadRequestError,
                400,
                message="Your credit balance is too low to access the Anthropic API.",
            ),
            409,
            "API_CREDITS_EXHAUSTED",
            "out_of_credits",
        ),
        (
            _status_error(
                anthropic.BadRequestError,
                400,
                body={"error": {"type": "billing_error", "message": "x"}},
            ),
            409,
            "API_CREDITS_EXHAUSTED",
            "out_of_credits",
        ),
        (
            _status_error(
                anthropic.BadRequestError,
                400,
                message="You have reached your specified workspace API usage limits.",
            ),
            409,
            "API_CREDITS_EXHAUSTED",
            "out_of_credits",
        ),
        (_status_error(anthropic.RateLimitError, 429), 429, "LLM_RATE_LIMITED", None),
        (_status_error(anthropic.BadRequestError, 400), 503, "LLM_UNAVAILABLE", None),
        (_status_error(anthropic.InternalServerError, 500), 503, "LLM_UNAVAILABLE", None),
        (LlmTimeoutError("op", 1.0), 503, "LLM_UNAVAILABLE", None),
        (KeyChanged(), 409, "API_KEY_REQUIRED", None),
    ],
)
def test_each_provider_failure_maps_to_its_code(exc, status, code, key_status):
    failure = provider_failure(exc, hosted=True)
    assert (failure.status, failure.code, failure.key_status) == (status, code, key_status)


def test_local_mode_keeps_one_unavailable_code():
    for exc in (
        _status_error(anthropic.AuthenticationError, 401),
        _status_error(anthropic.RateLimitError, 429),
    ):
        assert provider_failure(exc, hosted=False).code == "LLM_UNAVAILABLE"


def test_other_exceptions_are_not_provider_failures():
    assert provider_failure(ValueError("x"), hosted=True) is None


# ── The limiter ──────────────────────────────────────────────────────────


class _Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


def test_limiter_halves_after_a_429_and_recovers_a_slot_a_minute():
    clock = _Clock()
    limiter = AdaptiveLimiter(4, clock=clock)
    limiter.penalize()
    assert limiter.limit == 2
    limiter.penalize()
    limiter.penalize()
    assert limiter.limit == 1  # never below one

    clock.now += 59
    assert limiter.current_limit() == 1
    clock.now += 1
    assert limiter.current_limit() == 2
    clock.now += 600
    assert limiter.current_limit() == 4  # never above the ceiling


def test_limiter_holds_calls_at_the_limit():
    limiter = AdaptiveLimiter(2)
    limiter.acquire()
    limiter.acquire()
    assert limiter._active == 2
    limiter.release()
    limiter.acquire()  # a freed slot is reusable at once
    assert limiter._active == 2


def test_concurrency_comes_from_the_environment(monkeypatch):
    monkeypatch.setenv(writer_client.CONCURRENCY_VAR, "2")
    assert writer_client.limiter_for("someone").limit == 2
    monkeypatch.setenv(writer_client.CONCURRENCY_VAR, "nonsense")
    assert writer_client._configured_concurrency() == writer_client.DEFAULT_CONCURRENCY


class _RateLimited:
    def scan_consistency(self, **_kwargs):
        raise _status_error(anthropic.RateLimitError, 429)


def test_a_429_halves_that_writers_limiter_only():
    client = WriterLlmClient(_RateLimited(), "w1", 0, "ok")
    with pytest.raises(anthropic.RateLimitError):
        client.scan_consistency()
    assert writer_client.limiter_for("w1").limit == writer_client.DEFAULT_CONCURRENCY // 2
    assert writer_client.limiter_for("w2").limit == writer_client.DEFAULT_CONCURRENCY
    assert writer_client.limiter_for("w1")._active == 0  # the slot came back


# ── The stop signal ──────────────────────────────────────────────────────


class _Counting:
    def __init__(self) -> None:
        self.calls = 0

    def scan_consistency(self, **_kwargs):
        self.calls += 1
        return "ok"

    def stream_candidates(self):
        self.calls += 1
        yield "a"
        yield "b"


def test_a_replaced_key_stops_the_next_call_and_nothing_reaches_the_old_key():
    inner = _Counting()
    client = WriterLlmClient(inner, "w1", writer_client.generation("w1"), "ok")
    assert client.scan_consistency() == "ok"
    writer_client.stop_writer("w1")
    with pytest.raises(KeyChanged):
        client.scan_consistency()
    assert inner.calls == 1


def test_stopping_one_writer_leaves_the_other_running():
    a = WriterLlmClient(_Counting(), "a", 0, "ok")
    b = WriterLlmClient(_Counting(), "b", 0, "ok")
    writer_client.stop_writer("a")
    with pytest.raises(KeyChanged):
        a.scan_consistency()
    assert b.scan_consistency() == "ok"


def test_streams_hold_a_slot_until_consumed():
    client = WriterLlmClient(_Counting(), "w1", 0, "ok")
    stream = client.stream_candidates()
    limiter = writer_client.limiter_for("w1")
    assert list(stream) == ["a", "b"]
    assert limiter._active == 0


# ── Per-writer clients through the dependency ────────────────────────────


@pytest.fixture()
def hosted(monkeypatch, db_session):
    """Writer A owns the seeded project; both writers have a key unless a
    test removes it. Records which key each inner client was built from."""
    clear_accounts()
    set_hosted(monkeypatch)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-operator-key-NEVER")
    seed_envelope(db_session, load_fixture())
    built: list[str] = []
    inner = MockLlmClient()

    def factory(api_key: str):
        built.append(api_key)
        return inner

    monkeypatch.setattr(writer_client, "inner_factory", factory)
    a, b = hosted_client(), hosted_client()
    a_id = sign_in(a, "a@example.com")
    b_id = sign_in(b, "b@example.com")
    give_key(a)
    db_session.execute(update(ProjectRow).where(ProjectRow.id == PID).values(owner_user_id=a_id))
    db_session.commit()
    return {"a": a, "b": b, "a_id": a_id, "b_id": b_id, "built": built, "inner": inner}


def _structural_edit(client, value: str = "A new summary."):
    return client.patch(
        f"/api/v1/projects/{PID}",
        json=[{"op": "replace", "path": WHAT_HAPPENS, "value": value}],
    )


def _key_status(user_id: str) -> str | None:
    with SessionLocal() as db:
        row = db.get(ApiKeyRow, user_id)
        return None if row is None else str(row.status)


def test_hosted_calls_use_the_writers_key_never_the_operators(hosted):
    hosted["inner"].set_response("scan_consistency", ConsistencyScan(flags=[]))
    res = _structural_edit(hosted["a"])
    assert res.status_code == 200, res.text
    assert hosted["built"] == [TEST_API_KEY]


def test_clients_are_cached_per_writer_and_never_shared(hosted):
    built = hosted["built"]
    give_key(hosted["b"], "sk-ant-api03-writer-b-key-WxYz")
    load_a = lambda: (TEST_API_KEY, "ok")  # noqa: E731
    load_b = lambda: ("sk-ant-api03-writer-b-key-WxYz", "ok")  # noqa: E731
    a1 = writer_client.client_for(hosted["a_id"], load_a)
    a2 = writer_client.client_for(hosted["a_id"], load_a)
    b1 = writer_client.client_for(hosted["b_id"], load_b)
    assert a1 is a2
    assert b1 is not a1
    assert built == [TEST_API_KEY, "sk-ant-api03-writer-b-key-WxYz"]


def test_replacing_the_key_builds_a_new_client(hosted):
    load = lambda: (TEST_API_KEY, "ok")  # noqa: E731
    before = writer_client.client_for(hosted["a_id"], load)
    give_key(hosted["a"], "sk-ant-api03-replacement-key-QrSt")
    after = writer_client.client_for(hosted["a_id"], load)
    assert after is not before
    with pytest.raises(KeyChanged):
        before.check_current()


class _Failing:
    def __init__(self, exc: BaseException) -> None:
        self.exc = exc

    def scan_consistency(self, **_kwargs):
        raise self.exc


def _fail_with(monkeypatch, exc: BaseException) -> None:
    monkeypatch.setattr(writer_client, "inner_factory", lambda _key: _Failing(exc))


def test_a_rejected_key_is_marked_invalid_and_said_so(hosted, monkeypatch):
    _fail_with(monkeypatch, _status_error(anthropic.AuthenticationError, 401))
    res = _structural_edit(hosted["a"])
    assert res.status_code == 200, res.text
    assert res.json()["checkSkipped"]["code"] == "API_KEY_INVALID"
    assert _key_status(hosted["a_id"]) == "invalid"
    # The cached client knows too: the next AI call is refused without
    # spending a request to learn it again.
    client = writer_client.client_for(hosted["a_id"], lambda: None)
    assert client is not None and client.key_status == "invalid"


def test_a_rate_limit_comes_back_as_its_own_code(hosted, monkeypatch):
    _fail_with(monkeypatch, _status_error(anthropic.RateLimitError, 429))
    res = _structural_edit(hosted["a"])
    assert res.status_code == 429
    assert res.json()["error"]["code"] == "LLM_RATE_LIMITED"
    assert _key_status(hosted["a_id"]) == "ok"


def test_a_success_marks_an_out_of_credits_key_working_again(hosted):
    with SessionLocal() as db:
        db.execute(
            update(ApiKeyRow)
            .where(ApiKeyRow.user_id == hosted["a_id"])
            .values(status=keys.KeyStatus.out_of_credits)
        )
        db.commit()
    hosted["inner"].set_response("scan_consistency", ConsistencyScan(flags=[]))
    assert _structural_edit(hosted["a"]).status_code == 200
    assert _key_status(hosted["a_id"]) == "ok"


# ── Mid-session failures keep the writer's edit ──────────────────────────


def test_out_of_credits_mid_session_keeps_the_edit_unchecked(hosted, monkeypatch):
    _fail_with(monkeypatch, _status_error(anthropic.APIStatusError, 402))
    res = _structural_edit(hosted["a"], "Kept even though the check failed.")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["checkSkipped"] == {
        "code": "API_CREDITS_EXHAUSTED",
        "message": writer_client.SCAN_SKIPPED_MESSAGE,
    }
    assert body["consistencyFlags"] == []
    scene = body["project"]["seasons"][0]["episodes"][0]["scenes"][2]
    assert scene["whatHappens"] == "Kept even though the check failed."
    with SessionLocal() as db:
        saved = db.get(ProjectRow, PID).doc
    assert saved["seasons"][0]["episodes"][0]["scenes"][2]["whatHappens"] == (
        "Kept even though the check failed."
    )
    assert _key_status(hosted["a_id"]) == "out_of_credits"


def test_a_key_changed_mid_edit_keeps_the_edit_unchecked(hosted, monkeypatch):
    class _ChangesKey:
        def scan_consistency(self, **_kwargs):
            raise KeyChanged()

    monkeypatch.setattr(writer_client, "inner_factory", lambda _key: _ChangesKey())
    res = _structural_edit(hosted["a"])
    assert res.status_code == 200, res.text
    assert res.json()["checkSkipped"]["code"] == "API_KEY_REQUIRED"


def test_local_mode_structural_edit_failure_is_unchanged(seeded_project, monkeypatch):
    from fastapi.testclient import TestClient

    from llm.dependency import get_llm_client_provider
    from main import app

    app.dependency_overrides[get_llm_client_provider] = lambda: (
        lambda: _Failing(_status_error(anthropic.AuthenticationError, 401))
    )
    try:
        res = TestClient(app).patch(
            f"/api/v1/projects/{PID}",
            json=[{"op": "replace", "path": WHAT_HAPPENS, "value": "x"}],
        )
    finally:
        app.dependency_overrides.pop(get_llm_client_provider, None)
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "LLM_UNAVAILABLE"


# ── Narrative Map runs ───────────────────────────────────────────────────


def _queued_run(project_id: str, run_id: str, snapshot_id: str) -> None:
    with SessionLocal() as db:
        db.add(
            NarrativeMapRunRow(
                id=run_id,
                project_id=project_id,
                run_key=f"{project_id}:{run_id}",
                source_snapshot_id=snapshot_id,
                source_hash="h",
                analysis_version="v",
                status="running",
                phase="scene_analysis",
            )
        )
        db.commit()


def test_one_map_run_per_writer(hosted):
    with SessionLocal() as db:
        project = db.get(ProjectRow, PID)
        head = project.head_snapshot_id
    _queued_run(PID, "nmr-other", "snap-elsewhere")
    with narrative_map_runs._ACTIVE_RUN_LOCK:
        narrative_map_runs._ACTIVE_RUN_IDS.add("nmr-other")
    try:
        res = hosted["a"].post(
            f"/api/v1/projects/{PID}/narrative-map", headers={"If-Match": head}
        )
    finally:
        with narrative_map_runs._ACTIVE_RUN_LOCK:
            narrative_map_runs._ACTIVE_RUN_IDS.discard("nmr-other")
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "NARRATIVE_MAP_BUSY"


@pytest.mark.parametrize(
    ("exc", "code"),
    [
        (_status_error(anthropic.AuthenticationError, 401), "API_KEY_INVALID"),
        (_status_error(anthropic.APIStatusError, 402), "API_CREDITS_EXHAUSTED"),
        (KeyChanged(), "API_KEY_REQUIRED"),
    ],
)
def test_a_map_stopped_by_the_writers_key_can_be_rerun_after_a_fix(hosted, exc, code):
    with SessionLocal() as db:
        project = db.get(ProjectRow, PID)
        run, _ = narrative_map_runs.create_or_resume_run(
            db, project, source_snapshot_id=project.head_snapshot_id
        )
        run_id = run.id

    class _Stops:
        def infer_narrative_scene_analysis(self, **_kwargs):
            raise exc

    narrative_map_runs.execute_run(run_id, _Stops())
    with SessionLocal() as db:
        run = db.get(NarrativeMapRunRow, run_id)
        assert (run.status, run.error_code) == ("failed", code)
        project = db.get(ProjectRow, PID)
        resumed, should_enqueue = narrative_map_runs.create_or_resume_run(
            db, project, source_snapshot_id=project.head_snapshot_id
        )
        assert resumed.id == run_id
        assert should_enqueue


def test_local_map_401_stays_terminal(seeded_project, db_session):
    project = db_session.get(ProjectRow, PID)
    run, _ = narrative_map_runs.create_or_resume_run(
        db_session, project, source_snapshot_id=project.head_snapshot_id
    )

    class _Rejects:
        def infer_narrative_scene_analysis(self, **_kwargs):
            raise _status_error(anthropic.AuthenticationError, 401)

    narrative_map_runs.execute_run(run.id, _Rejects())
    db_session.expire_all()
    assert db_session.get(NarrativeMapRunRow, run.id).error_code == "LLM_REQUEST_REFUSED"


# ── The import stream ────────────────────────────────────────────────────


def _import_frames(client, key: str) -> list[tuple[str, dict]]:
    import json
    import re

    body = {
        "title": "On my key",
        "source": {"format": "fountain", "content": "INT. BAR - DAY\nMarta waits."},
    }
    text = client.post(
        "/api/v1/projects/import", json=body, headers={"Idempotency-Key": key}
    ).text
    return [
        (
            re.search(r"^event: (.*)$", frame, re.M).group(1),
            json.loads(re.search(r"^data: (.*)$", frame, re.M).group(1)),
        )
        for frame in text.strip().split("\n\n")
    ]


class _ImportRejected(MockLlmClient):
    def segment_scene(self, **_kwargs):
        raise _status_error(anthropic.AuthenticationError, 401)


def test_an_import_on_a_rejected_key_pauses_resumably_with_its_code(hosted, monkeypatch):
    from storage.models import ImportRunRow

    monkeypatch.setattr(writer_client, "inner_factory", lambda _key: _ImportRejected())
    frames = _import_frames(hosted["a"], "rejected-1")
    event, data = frames[-1]
    assert event == "failed"
    assert data["error"] == {
        "code": "API_KEY_INVALID",
        "message": writer_client.KEY_REJECTED_MESSAGE,
    }
    with SessionLocal() as db:
        run = (
            db.query(ImportRunRow)
            .filter(ImportRunRow.idempotency_key.like("%rejected-1"))
            .one()
        )
        assert (run.status, run.error_code) == ("failed", "API_KEY_INVALID")
        owned = db.query(ProjectRow).filter(ProjectRow.owner_user_id == hosted["a_id"])
        assert [p.id for p in owned] == [PID]


def test_an_import_needs_a_key(hosted):
    res = hosted["b"].post(
        "/api/v1/projects/import",
        json={"title": "x", "source": {"format": "fountain", "content": "INT. A - DAY\nx"}},
        headers={"Idempotency-Key": "no-key-1"},
    )
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "API_KEY_REQUIRED"
    assert hosted["built"] == []
