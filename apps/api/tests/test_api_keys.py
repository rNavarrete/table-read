"""T12.3 your own API key: encrypted storage, validation via the Models
API, the key never leaving the server, and read-only without a key (sign-in
design; build plan T12.3 acceptance)."""

from __future__ import annotations

import logging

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
from storage.db import SessionLocal
from storage.models import ApiKeyRow, ProjectRow
from storage.seed import load_fixture, seed_envelope

PID = "proj-longpour"
KEY_URL = "/api/v1/account/api-key"


@pytest.fixture()
def writer(monkeypatch):
    clear_accounts()
    set_hosted(monkeypatch)
    client = hosted_client()
    user_id = sign_in(client, "w@example.com")
    return client, user_id


@pytest.fixture()
def anthropic(monkeypatch):
    """Route key checks to a fake Models API instead of the dev transport;
    returns the list of requests it saw. Hard rule 1: nothing reaches the
    network."""
    seen: list[httpx.Request] = []
    responses: list[httpx.Response | Exception] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        result = responses.pop(0) if responses else httpx.Response(200, json={"data": []})
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.delenv("TABLEREAD_DEV_AUTH", raising=False)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.setattr(keys, "transport_factory", lambda: httpx.MockTransport(handler))
    return seen, responses


def _assert_key_absent(text: str) -> None:
    assert TEST_API_KEY not in text
    assert TEST_API_KEY[:-4] not in text


# ── Saving and validating ────────────────────────────────────────────────


def test_saves_a_validated_key_and_returns_only_its_hint(writer, anthropic):
    client, _ = writer
    seen, _ = anthropic
    res = client.put(KEY_URL, json={"apiKey": f"  {TEST_API_KEY}  "})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["keyHint"] == "AbCd"
    assert body["status"] == "ok"
    assert body["lastValidatedAt"] is not None
    assert body["warning"] is None
    _assert_key_absent(res.text)

    assert len(seen) == 1
    assert seen[0].url.path == "/v1/models"
    assert seen[0].headers["x-api-key"] == TEST_API_KEY

    me = client.get("/api/v1/me")
    assert me.json()["hasApiKey"] is True and me.json()["keyHint"] == "AbCd"
    _assert_key_absent(me.text)
    got = client.get(KEY_URL)
    assert got.json()["keyHint"] == "AbCd"
    _assert_key_absent(got.text)


def test_a_key_anthropic_rejects_is_not_saved(writer, anthropic):
    client, _ = writer
    _, responses = anthropic
    responses.append(httpx.Response(401, json={"type": "error"}))
    res = client.put(KEY_URL, json={"apiKey": TEST_API_KEY})
    assert res.status_code == 422
    assert res.json()["error"] == {
        "code": "API_KEY_INVALID",
        "message": "Anthropic didn't accept this key.",
    }
    _assert_key_absent(res.text)
    assert client.get("/api/v1/me").json()["hasApiKey"] is False


@pytest.mark.parametrize(
    "failure",
    [httpx.Response(500, json={}), httpx.Response(429, json={}), httpx.ConnectError("down")],
)
def test_a_key_that_cant_be_checked_is_saved_with_a_warning(writer, anthropic, failure):
    client, _ = writer
    _, responses = anthropic
    responses.append(failure)
    res = client.put(KEY_URL, json={"apiKey": TEST_API_KEY})
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["lastValidatedAt"] is None
    assert "couldn't check it" in body["warning"]


def test_something_that_isnt_a_key_is_refused_before_checking(writer, anthropic):
    client, _ = writer
    seen, _ = anthropic
    res = client.put(KEY_URL, json={"apiKey": "too short"})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION"
    assert seen == []


def test_replace_and_remove(writer, anthropic):
    client, _ = writer
    give_key(client)
    give_key(client, "sk-ant-api03-a-different-key-entirely-WxYz")
    assert client.get(KEY_URL).json()["keyHint"] == "WxYz"
    assert client.delete(KEY_URL).status_code == 204
    assert client.get(KEY_URL).json() == {
        "keyHint": None,
        "status": None,
        "lastValidatedAt": None,
        "warning": None,
    }
    assert client.get("/api/v1/me").json()["hasApiKey"] is False


def test_key_is_never_logged(writer, anthropic, caplog):
    client, _ = writer
    _, responses = anthropic
    caplog.set_level(logging.DEBUG)
    responses.extend([httpx.Response(401, json={}), httpx.ConnectError("x"), httpx.Response(200)])
    for _ in range(3):
        client.put(KEY_URL, json={"apiKey": TEST_API_KEY})
    client.get(KEY_URL)
    client.get("/api/v1/me")
    _assert_key_absent(caplog.text)


# ── Storage ──────────────────────────────────────────────────────────────


def test_key_is_stored_encrypted(writer):
    client, user_id = writer
    give_key(client)
    with SessionLocal() as db:
        row = db.get(ApiKeyRow, user_id)
        assert TEST_API_KEY.encode() not in row.ciphertext
        assert row.ciphertext[0] == keys.KEY_VERSION
        assert keys.load_key(db, user_id) == TEST_API_KEY


def test_each_save_uses_a_fresh_nonce(writer):
    _, user_id = writer
    assert keys.encrypt(user_id, TEST_API_KEY) != keys.encrypt(user_id, TEST_API_KEY)


def test_a_wrong_master_key_fails_closed(writer, monkeypatch):
    client, user_id = writer
    give_key(client)
    monkeypatch.setenv("TABLEREAD_KEY_ENCRYPTION_KEY", "cd" * 32)
    with SessionLocal() as db:
        assert keys.load_key(db, user_id) is None
        assert db.get(ApiKeyRow, user_id).status == "invalid"
    me = client.get("/api/v1/me").json()
    # The writer is asked to add it again.
    assert me["hasApiKey"] is False and me["keyHint"] == "AbCd"


def test_a_key_copied_to_another_writer_does_not_decrypt(writer):
    _, user_id = writer
    blob = keys.encrypt(user_id, TEST_API_KEY)
    with pytest.raises(keys.KeyUnreadable):
        keys.decrypt("user-someone-else", blob)


def test_key_routes_are_hosted_only():
    client = hosted_client()
    assert client.get(KEY_URL).status_code == 404


# ── Read-only without a key ──────────────────────────────────────────────


@pytest.fixture()
def owned_project(writer, db_session):
    client, user_id = writer
    seed_envelope(db_session, load_fixture())
    db_session.execute(update(ProjectRow).where(ProjectRow.id == PID).values(owner_user_id=user_id))
    db_session.commit()
    return client, user_id


_FORMAT = {
    "genre": "drama",
    "runtimeMinutes": 30,
    "actCount": 3,
    "coldOpen": False,
    "tag": False,
    "serialization": 0.5,
}


def _rename(client):
    return client.patch(
        f"/api/v1/projects/{PID}",
        json=[{"op": "replace", "path": "/title", "value": "Renamed"}],
    )


def test_without_a_key_projects_are_read_only(owned_project):
    client, _ = owned_project
    assert client.get("/api/v1/projects").status_code == 200
    assert client.get(f"/api/v1/projects/{PID}").status_code == 200
    assert client.get(f"/api/v1/projects/{PID}/export.json").status_code == 200

    for res in (
        _rename(client),
        client.post(f"/api/v1/projects/{PID}/undo", json={}),
        client.post("/api/v1/ledger/fact-01/confirm", json={}),
        client.post(
            "/api/v1/projects",
            json={"title": "New", "premise": "", "format": _FORMAT},
            headers={"Idempotency-Key": "k-ro"},
        ),
    ):
        assert res.status_code == 409, res.text
        assert res.json()["error"] == {
            "code": "API_KEY_REQUIRED",
            "message": "Add your Anthropic API key in Settings to make changes.",
        }


def test_without_a_key_a_project_can_still_be_deleted(owned_project):
    client, _ = owned_project
    assert client.delete(f"/api/v1/projects/{PID}").status_code == 204


def test_with_a_key_changes_are_allowed(owned_project):
    client, _ = owned_project
    give_key(client)
    assert _rename(client).status_code == 200


def test_a_rejected_key_is_read_only_again(owned_project):
    client, user_id = owned_project
    give_key(client)
    with SessionLocal() as db:
        db.get(ApiKeyRow, user_id).status = "invalid"
        db.commit()
    assert _rename(client).status_code == 409


def test_local_mode_needs_no_key(db_session):
    from fastapi.testclient import TestClient

    from main import app

    seed_envelope(db_session, load_fixture())
    res = TestClient(app).patch(
        f"/api/v1/projects/{PID}",
        json=[{"op": "replace", "path": "/title", "value": "Local rename"}],
    )
    assert res.status_code == 200, res.text
