"""T12.2 private projects: the ownership gate on every project and child-id
route, owner-scoped listing, idempotency and purge, and claiming a local
database (sign-in design; build plan T12.2 acceptance)."""

from __future__ import annotations

import re

import pytest
from fastapi.routing import APIRoute
from hosted_helpers import clear_accounts, give_key, hosted_client, set_hosted, sign_in
from sqlalchemy import select, update

from auth.ownership import OWNERSHIP_GATES
from main import app
from storage import snapshots
from storage.assign_owner import assign_owner
from storage.db import SessionLocal
from storage.models import (
    ChangeSetRow,
    ConsistencyFlagRow,
    ImportRunRow,
    LedgerFactRow,
    ProjectRow,
    UserRow,
)
from storage.seed import load_fixture, seed_envelope

PID = "proj-longpour"
FACT = "fact-01"
FLAG = "flag-own-1"
CHANGE_SET = "cs-own-1"

# Routes under /api/v1 with no project or child id. Each is safe for a
# different reason, stated here; anything new must be gated or added here
# with its reason.
UNGATED = {
    ("GET", "/api/v1/health"): "public",
    ("GET", "/api/v1/me"): "the caller's own account",
    ("GET", "/api/v1/account/api-key"): "the caller's own key",
    ("PUT", "/api/v1/account/api-key"): "the caller's own key",
    ("DELETE", "/api/v1/account/api-key"): "the caller's own key",
    ("PATCH", "/api/v1/account/profile"): "the caller's own account",
    ("GET", "/api/v1/account/sign-in"): "the caller's own account",
    ("DELETE", "/api/v1/account/sign-in/google"): "the caller's own account",
    ("POST", "/api/v1/account/delete"): "the caller's own account",
    ("POST", "/api/v1/account/sessions/sign-out-everywhere"): "the caller's own account",
    ("POST", "/api/v1/auth/link"): "sign-in",
    ("POST", "/api/v1/auth/peek"): "sign-in",
    ("POST", "/api/v1/auth/verify"): "sign-in",
    ("POST", "/api/v1/auth/signout"): "sign-in",
    ("GET", "/api/v1/auth/dev-last-link"): "sign-in, dev only",
    ("GET", "/api/v1/auth/methods"): "sign-in",
    ("GET", "/api/v1/auth/google/start"): "sign-in",
    ("GET", "/api/v1/auth/google/callback"): "sign-in",
    ("GET", "/api/v1/auth/google/dev-authorize"): "sign-in, dev only",
    ("GET", "/api/v1/projects"): "lists only the caller's projects",
    ("POST", "/api/v1/projects"): "creates a project owned by the caller",
    ("POST", "/api/v1/projects/import"): "creates a project owned by the caller",
    ("POST", "/api/v1/projects/import/extract-pdf"): "reads the upload only",
}


def _api_routes() -> list:
    """Every route under /api, with `path`, `methods` and `dependant`,
    whether registered on the app or on an included router."""
    routes: list = []
    for route in app.routes:
        if isinstance(route, APIRoute):
            routes.append(route)
        elif hasattr(route, "effective_route_contexts"):
            routes.extend(route.effective_route_contexts())
    return [route for route in routes if route.path.startswith("/api/")]


def _calls(dependant) -> set:
    found = set()
    for dep in dependant.dependencies:
        found.add(dep.call)
        found |= _calls(dep)
    return found


# ── Route coverage ───────────────────────────────────────────────────────


def test_every_route_with_an_id_goes_through_the_ownership_gate():
    gated, missing = [], []
    for route in _api_routes():
        for method in route.methods:
            key = (method, route.path)
            has_gate = bool(_calls(route.dependant) & set(OWNERSHIP_GATES))
            if "{" in route.path:
                (gated if has_gate else missing).append(key)
            elif key not in UNGATED and not has_gate:
                missing.append(key)
    assert not missing, f"routes that skip the ownership gate: {missing}"
    assert len(gated) > 40  # sanity: the sweep actually saw the app


def test_ungated_list_has_no_stale_entries():
    present = {(m, r.path) for r in _api_routes() for m in r.methods}
    assert set(UNGATED) <= present


# ── Two writers ──────────────────────────────────────────────────────────


@pytest.fixture()
def writers(monkeypatch, db_session):
    """Writer A owns the seeded "Long Pour" project, with a fact, a flag and
    a Change Set inside it; writer B owns nothing."""
    clear_accounts()
    set_hosted(monkeypatch)
    seed_envelope(db_session, load_fixture())
    db_session.query(ChangeSetRow).filter_by(id=CHANGE_SET).delete()
    db_session.query(ConsistencyFlagRow).filter_by(id=FLAG).delete()
    db_session.add(
        ChangeSetRow(id=CHANGE_SET, project_id=PID, doc={"id": CHANGE_SET}, status="draft")
    )
    db_session.add(
        ConsistencyFlagRow(
            id=FLAG,
            project_id=PID,
            object_type="scene",
            object_id="scene-1",
            fact_id=None,
            explanation="x",
            severity="tension",
            status="open",
            source_change="snap-root",
        )
    )
    db_session.commit()
    a, b = hosted_client(), hosted_client()
    a_id = sign_in(a, "a@example.com")
    sign_in(b, "b@example.com")
    give_key(a)
    give_key(b)
    db_session.execute(update(ProjectRow).where(ProjectRow.id == PID).values(owner_user_id=a_id))
    db_session.commit()
    return a, b, a_id


def _fill(path: str) -> str:
    values = {
        "pid": PID,
        "fact_id": FACT,
        "fid": FLAG,
        "sid": "scene-1",
        "run_id": "latest",
        "lens": "save_the_cat",
        "target_id": "char-dan",
        "name": "spark",
        "collection": "notes",
        "item_id": "note-1",
    }

    def sub(match: re.Match) -> str:
        param = match.group(1)
        if param == "cid":
            return CHANGE_SET if path.startswith("/api/v1/change-sets") else "char-marta"
        return values[param]

    return re.sub(r"\{(\w+)\}", sub, path)


def _snapshot(db) -> tuple:
    project = db.get(ProjectRow, PID)
    return (
        project.head_snapshot_id,
        db.get(LedgerFactRow, FACT).status,
        db.get(ConsistencyFlagRow, FLAG).status,
        db.get(ChangeSetRow, CHANGE_SET).status,
    )


def test_writer_b_is_refused_writer_a_objects_on_every_route(writers):
    a, b, _ = writers
    with SessionLocal() as db:
        before = _snapshot(db)

    tried = []
    for route in _api_routes():
        if "{" not in route.path:
            continue
        for method in route.methods:
            url = _fill(route.path)
            res = b.request(method, url, json={}, headers={"If-Match": "x"})
            tried.append((method, route.path))
            assert res.status_code == 404, (method, url, res.status_code, res.text[:200])
            assert res.json()["error"]["code"] == "NOT_FOUND", (method, url)
            # Not even the project's title leaks into the refusal.
            assert "Long Pour" not in res.text

    with SessionLocal() as db:
        assert _snapshot(db) == before

    families = {
        "read": ("GET", "/api/v1/projects/{pid}"),
        "change": ("PATCH", "/api/v1/projects/{pid}"),
        "delete": ("DELETE", "/api/v1/projects/{pid}"),
        "undo": ("POST", "/api/v1/projects/{pid}/undo"),
        "restore": ("POST", "/api/v1/projects/{pid}/restore"),
        "export": ("GET", "/api/v1/projects/{pid}/export.json"),
        "ledger": ("POST", "/api/v1/ledger/{fact_id}/confirm"),
        "flags": ("POST", "/api/v1/consistency-flags/{fid}/dismiss"),
        "change sets": ("POST", "/api/v1/change-sets/{cid}/apply"),
        "checks": ("POST", "/api/v1/projects/{pid}/structure-checks/{lens}"),
        "narrative map": ("POST", "/api/v1/projects/{pid}/narrative-map"),
        "candidates": ("POST", "/api/v1/projects/{pid}/scenes/{sid}/candidates"),
    }
    for family, key in families.items():
        assert key in tried, family


def test_writer_a_still_reaches_their_own(writers):
    a, _, _ = writers
    assert a.get(f"/api/v1/projects/{PID}").status_code == 200
    assert a.get(f"/api/v1/projects/{PID}/ledger").status_code == 200
    res = a.post(f"/api/v1/consistency-flags/{FLAG}/dismiss", json={})
    assert res.status_code == 200, res.text


def test_list_shows_only_your_projects(writers):
    a, b, _ = writers
    assert [p["id"] for p in a.get("/api/v1/projects").json()] == [PID]
    assert b.get("/api/v1/projects").json() == []


def test_unowned_rows_are_nobodys_in_hosted_mode(writers):
    a, _, _ = writers
    with SessionLocal() as db:
        db.execute(update(ProjectRow).where(ProjectRow.id == PID).values(owner_user_id=None))
        db.commit()
    assert a.get(f"/api/v1/projects/{PID}").status_code == 404
    assert a.get("/api/v1/projects").json() == []


def test_new_projects_belong_to_their_creator(writers):
    _, b, _ = writers
    res = b.post(
        "/api/v1/projects",
        json={"title": "B's show", "format": _FORMAT, "premise": ""},
        headers={"Idempotency-Key": "key-b-1"},
    )
    assert res.status_code == 201, res.text
    pid = res.json()["id"]
    with SessionLocal() as db:
        owner = db.get(ProjectRow, pid).owner_user_id
        b_id = db.scalar(select(UserRow.id).where(UserRow.email == "b@example.com"))
    assert owner == b_id
    assert [p["id"] for p in b.get("/api/v1/projects").json()] == [pid]


_FORMAT = {
    "genre": "drama",
    "runtimeMinutes": 30,
    "actCount": 3,
    "coldOpen": False,
    "tag": False,
    "serialization": 0.5,
}


def test_another_writers_idempotency_key_is_a_fresh_request(writers):
    a, b, _ = writers
    body = {"title": "Same", "format": _FORMAT, "premise": ""}
    headers = {"Idempotency-Key": "shared-key"}
    first = a.post("/api/v1/projects", json=body, headers=headers).json()
    replay = a.post("/api/v1/projects", json=body, headers=headers).json()
    assert replay["id"] == first["id"]

    other = b.post("/api/v1/projects", json=body, headers=headers)
    assert other.status_code == 201
    assert other.json()["id"] != first["id"]
    # And a different body under A's key isn't a conflict for B either.
    third = b.post("/api/v1/projects", json={**body, "title": "Else"}, headers={
        "Idempotency-Key": "shared-key-2"
    })
    assert third.status_code == 201


def test_another_writers_import_key_is_a_fresh_run(writers, monkeypatch):
    from auth.ownership import scoped_idempotency_key
    from auth.service import SignedInUser
    from fountain import import_runs

    _, _, a_id = writers
    with SessionLocal() as db:
        b_id = db.scalar(select(UserRow.id).where(UserRow.email == "b@example.com"))
        a = SignedInUser(id=a_id, email="a@example.com")
        b = SignedInUser(id=b_id, email="b@example.com")
        run_a, _ = import_runs.create_or_resume_run(
            db,
            idempotency_key=scoped_idempotency_key(a, "k"),
            request_hash="h",
            content="INT. A - DAY",
            owner_user_id=a_id,
        )
        run_b, execute = import_runs.create_or_resume_run(
            db,
            idempotency_key=scoped_idempotency_key(b, "k"),
            request_hash="h",
            content="INT. A - DAY",
            owner_user_id=b_id,
        )
        assert run_b.id != run_a.id and execute
        assert run_b.owner_user_id == b_id


def test_local_mode_keys_and_owners_are_unchanged():
    from auth.deps import LOCAL_USER
    from auth.ownership import owner_id_for, scoped_idempotency_key

    assert scoped_idempotency_key(LOCAL_USER, "k") == "k"
    assert owner_id_for(LOCAL_USER) is None


# ── Purge ────────────────────────────────────────────────────────────────


def _run(db, run_id: str, owner: str | None, source_hash: str, **fields) -> None:
    db.add(
        ImportRunRow(
            id=run_id,
            idempotency_key=f"key-{run_id}",
            owner_user_id=owner,
            request_hash="h",
            source_hash=source_hash,
            analysis_version="v",
            status=fields.pop("status", "failed"),
            phase="x",
            **fields,
        )
    )


def test_purge_leaves_other_writers_runs_alone(writers):
    a, _, a_id = writers
    with SessionLocal() as db:
        b_id = db.scalar(select(UserRow.id).where(UserRow.email == "b@example.com"))
        _run(db, "run-a-done", a_id, "same-script", status="completed", result_project_id=PID)
        _run(db, "run-a-failed", a_id, "same-script")
        _run(db, "run-b-failed", b_id, "same-script")
        db.commit()

    assert a.delete(f"/api/v1/projects/{PID}").status_code == 204
    with SessionLocal() as db:
        left = set(db.scalars(select(ImportRunRow.id)))
    assert "run-a-done" not in left and "run-a-failed" not in left
    assert "run-b-failed" in left


def test_local_purge_still_clears_failed_runs_of_the_same_script(db_session):
    seed_envelope(db_session, load_fixture())
    _run(db_session, "run-l-done", None, "s", status="completed", result_project_id=PID)
    _run(db_session, "run-l-failed", None, "s")
    db_session.commit()
    snapshots.purge_project(db_session, PID)
    left = set(db_session.scalars(select(ImportRunRow.id)))
    assert not left & {"run-l-done", "run-l-failed"}


# ── Claiming a local database ────────────────────────────────────────────


def test_assign_owner_claims_every_ownerless_row(db_session):
    clear_accounts()
    seed_envelope(db_session, load_fixture())
    _run(db_session, "run-x", None, "s")
    _run(db_session, "run-y", "user-someone-else", "s")
    db_session.commit()

    user_id, projects, runs = assign_owner(db_session, " Writer@Example.com ")
    assert projects >= 1 and runs >= 1
    db_session.expire_all()
    assert db_session.get(ProjectRow, PID).owner_user_id == user_id
    assert db_session.get(ImportRunRow, "run-x").owner_user_id == user_id
    assert db_session.get(ImportRunRow, "run-y").owner_user_id == "user-someone-else"
    assert db_session.get(UserRow, user_id).email == "writer@example.com"

    # Twice changes nothing, and reuses the account.
    again = assign_owner(db_session, "writer@example.com")
    assert again == (user_id, 0, 0)
    db_session.query(ImportRunRow).delete()
    db_session.commit()


def test_claimed_project_is_reachable_after_sign_in(monkeypatch, db_session):
    clear_accounts()
    seed_envelope(db_session, load_fixture())
    db_session.execute(update(ProjectRow).values(owner_user_id=None))
    db_session.commit()
    assign_owner(db_session, "owner@example.com")
    set_hosted(monkeypatch)
    client = hosted_client()
    sign_in(client, "owner@example.com")
    assert client.get(f"/api/v1/projects/{PID}").status_code == 200
