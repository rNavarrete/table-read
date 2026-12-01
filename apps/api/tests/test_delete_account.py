"""T12.5 delete account: type-to-confirm, every row the writer owns goes in
one transaction, nobody else's is touched, and running work can't write
after the delete (sign-in design "T12.5"; build plan T12.5 acceptance)."""

from __future__ import annotations

import json
import re
import uuid

import pytest
from hosted_helpers import clear_accounts, give_key, hosted_client, set_hosted, sign_in
from sqlalchemy import update

from auth.service import delete_account
from llm import writer_client
from llm.mock import MockLlmClient
from storage import snapshots
from storage.db import SessionLocal
from storage.models import (
    ApiKeyRow,
    ChangeSetRow,
    ConsistencyFlagRow,
    ImportRunRow,
    ImportRunUnitRow,
    LedgerFactRow,
    LoginTokenRow,
    NarrativeMapRunRow,
    ProjectRow,
    SessionRow,
    SnapshotRow,
    SuggestionHistoryRow,
    UserIdentityRow,
    UserRow,
)
from storage.seed import load_fixture, seed_envelope

PID = "proj-longpour"
URL = "/api/v1/account/delete"
SCRIPT = "INT. BAR - NIGHT\n\nMarta wipes the counter.\n"


def _import(client, key: str) -> list[tuple[str, dict]]:
    text = client.post(
        "/api/v1/projects/import",
        json={"title": "Mine", "source": {"format": "fountain", "content": SCRIPT}},
        headers={"Idempotency-Key": key},
    ).text
    return [
        (
            re.search(r"^event: (.*)$", frame, re.M).group(1),
            json.loads(re.search(r"^data: (.*)$", frame, re.M).group(1)),
        )
        for frame in text.strip().split("\n\n")
    ]


@pytest.fixture()
def writers(monkeypatch, db_session):
    """Writer A owns the seeded project, an imported project, a Google link
    and a failed import with saved units; writer B owns an imported project."""
    clear_accounts()
    with SessionLocal() as db:
        db.query(UserIdentityRow).delete()
        db.commit()
    set_hosted(monkeypatch)
    seed_envelope(db_session, load_fixture())
    a, b = hosted_client(), hosted_client()
    a_id = sign_in(a, "a@example.com")
    b_id = sign_in(b, "b@example.com")
    give_key(a)
    give_key(b)
    db_session.execute(update(ProjectRow).where(ProjectRow.id == PID).values(owner_user_id=a_id))
    db_session.add(
        UserIdentityRow(
            id=f"ident-{uuid.uuid4().hex}", user_id=a_id, provider="google", subject="g-a"
        )
    )
    run_id = f"run-{uuid.uuid4().hex}"
    db_session.add(
        ImportRunRow(
            id=run_id,
            idempotency_key=f"{a_id}:paused",
            request_hash="h",
            source_hash="s",
            analysis_version="v",
            status="failed",
            phase="segmenting_beats",
            owner_user_id=a_id,
        )
    )
    db_session.add(
        ImportRunUnitRow(
            id=f"{run_id}:segmenting_beats:0",
            run_id=run_id,
            stage="segmenting_beats",
            unit_index=0,
            payload={"scene text": "verbatim"},
        )
    )
    db_session.commit()
    assert _import(a, "a-import")[-1][0] == "complete"
    assert _import(b, "b-import")[-1][0] == "complete"
    yield {"a": a, "b": b, "a_id": a_id, "b_id": b_id}
    # Other suites expect only the fixture's project in the shared test DB.
    with SessionLocal() as db:
        for (pid,) in db.query(ProjectRow.id).filter(ProjectRow.id != PID).all():
            snapshots.purge_project(db, pid)
        db.query(ImportRunUnitRow).delete()
        db.query(ImportRunRow).delete()
        db.commit()


def _owned(user_id: str) -> dict:
    with SessionLocal() as db:
        pids = [p for (p,) in db.query(ProjectRow.id).filter_by(owner_user_id=user_id)]
        runs = [r for (r,) in db.query(ImportRunRow.id).filter_by(owner_user_id=user_id)]
        counts = {
            "projects": len(pids),
            "runs": len(runs),
            "units": db.query(ImportRunUnitRow).filter(ImportRunUnitRow.run_id.in_(runs)).count(),
            "key": db.query(ApiKeyRow).filter_by(user_id=user_id).count(),
            "identities": db.query(UserIdentityRow).filter_by(user_id=user_id).count(),
            "sessions": db.query(SessionRow).filter_by(user_id=user_id).count(),
            "user": db.query(UserRow).filter_by(id=user_id).count(),
        }
        for model in (
            SnapshotRow,
            LedgerFactRow,
            ChangeSetRow,
            ConsistencyFlagRow,
            SuggestionHistoryRow,
            NarrativeMapRunRow,
        ):
            counts[model.__tablename__] = (
                db.query(model).filter(model.project_id.in_(pids)).count() if pids else 0
            )
        return counts


def _tokens(email: str) -> int:
    with SessionLocal() as db:
        return db.query(LoginTokenRow).filter_by(user_email=email).count()


def test_deleting_removes_everything_the_writer_owns(writers):
    before = _owned(writers["a_id"])
    assert before["projects"] == 2 and before["units"] == 1 and before["identities"] == 1
    assert before["snapshots"] > 0 and before["ledger_facts"] > 0
    b_before = _owned(writers["b_id"])

    res = writers["a"].post(URL, json={"confirmEmail": "  A@Example.com "})
    assert res.status_code == 204, res.text
    assert "Max-Age=0" in res.headers["set-cookie"]

    assert all(count == 0 for count in _owned(writers["a_id"]).values()), _owned(writers["a_id"])
    assert _tokens("a@example.com") == 0
    # Writer B is untouched.
    assert _owned(writers["b_id"]) == b_before
    assert _tokens("b@example.com") > 0
    assert writers["b"].get("/api/v1/me").status_code == 200
    # Signed out, and the session is gone server-side too.
    assert writers["a"].get("/api/v1/me").status_code == 401


def test_the_email_must_match(writers):
    before = _owned(writers["a_id"])
    res = writers["a"].post(URL, json={"confirmEmail": "b@example.com"})
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "VALIDATION"
    assert _owned(writers["a_id"]) == before


def test_deleting_stops_running_work_first(writers):
    built_at = writer_client.generation(writers["a_id"])
    other = writer_client.generation(writers["b_id"])
    writers["a"].post(URL, json={"confirmEmail": "a@example.com"})
    assert writer_client.generation(writers["a_id"]) == built_at + 1
    assert writer_client.generation(writers["b_id"]) == other


def test_an_import_running_during_the_delete_writes_nothing(writers, monkeypatch):
    a_id = writers["a_id"]

    class _DeletesMidway(MockLlmClient):
        """The account is deleted while the first scene's call is out."""

        def segment_scene(self, **kwargs):
            with SessionLocal() as db:
                delete_account(db, a_id)
            return super().segment_scene(**kwargs)

    monkeypatch.setattr(writer_client, "inner_factory", lambda _key: _DeletesMidway())
    writer_client.reset()  # drop the client cached by the fixture's import
    frames = _import(writers["a"], "racing-1")
    event, data = frames[-1]
    assert event == "failed"
    assert data["error"]["code"] == "UNAUTHENTICATED"
    assert all(count == 0 for count in _owned(a_id).values()), _owned(a_id)


def test_a_finished_import_for_a_deleted_writer_creates_no_project(writers):
    a_id = writers["a_id"]
    with SessionLocal() as db:
        delete_account(db, a_id)
        with pytest.raises(snapshots.OwnerGone):
            snapshots.create_project_with_state(
                db,
                snapshots.mint_project_id(),
                snapshots.mint_snapshot_id(),
                load_fixture()["project"],
                [],
                [],
                "Imported fountain script",
                owner_user_id=a_id,
            )
        assert db.query(ProjectRow).filter_by(owner_user_id=a_id).count() == 0


def test_local_mode_has_no_account_to_delete(seeded_project):
    from fastapi.testclient import TestClient

    from main import app

    res = TestClient(app).post(URL, json={"confirmEmail": "x@example.com"})
    assert res.status_code == 404
