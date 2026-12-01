"""The Account page's routes (accounts design, "Account page"): profile,
sign-in methods with linking Google while signed in, and signing out
everywhere. Google's token endpoint is mocked; no test calls Google."""

from __future__ import annotations

import base64
import json
import time
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from hosted_helpers import clear_accounts, hosted_client, set_hosted, sign_in
from sqlalchemy import select

from auth import google
from storage.db import SessionLocal
from storage.models import UserIdentityRow, UserRow

CLIENT_ID = "client-123.apps.googleusercontent.com"


@pytest.fixture(autouse=True)
def _clean_accounts():
    clear_accounts()
    yield


@pytest.fixture()
def hosted(monkeypatch):
    set_hosted(monkeypatch)
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)


@pytest.fixture()
def google_claims(hosted, monkeypatch) -> dict:
    """A configured Google client; set keys on the returned dict to change
    the next ID token's claims."""
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "shh")
    claims: dict = {}

    def part(obj) -> str:
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=").decode()

    def handler(request: httpx.Request) -> httpx.Response:
        body = {
            "iss": "https://accounts.google.com",
            "aud": CLIENT_ID,
            "exp": int(time.time()) + 300,
            "sub": "google-sub-1",
            "email": "someone@gmail.com",
            "email_verified": True,
            "name": "Rosa Diaz",
            "picture": "https://lh3.googleusercontent.com/a/photo",
            **claims,
        }
        return httpx.Response(200, json={"id_token": f"{part({})}.{part(body)}.sig"})

    monkeypatch.setattr(
        google, "transport_factory", lambda: httpx.MockTransport(handler)
    )
    return claims


def _google(client, *, link: bool):
    params = {"next": "/account"}
    if link:
        params["link"] = "1"
    res = client.get("/api/v1/auth/google/start", params=params, follow_redirects=False)
    state = parse_qs(urlsplit(res.headers["location"]).query)["state"][0]
    return client.get(
        "/api/v1/auth/google/callback",
        params={"code": "c", "state": state},
        follow_redirects=False,
    )


# ── Profile ──────────────────────────────────────────────────────────────


def test_me_carries_no_profile_until_one_is_set(hosted):
    client = hosted_client()
    sign_in(client)
    me = client.get("/api/v1/me").json()
    assert me["displayName"] is None
    assert me["avatarUrl"] is None


def test_the_writer_names_themselves_and_blank_clears_it(hosted):
    client = hosted_client()
    sign_in(client)
    res = client.patch("/api/v1/account/profile", json={"displayName": "  Rosa   D. "})
    assert res.status_code == 200
    assert res.json()["displayName"] == "Rosa D."
    res = client.patch("/api/v1/account/profile", json={"displayName": "   "})
    assert res.json()["displayName"] is None


def test_a_name_over_80_characters_is_refused(hosted):
    client = hosted_client()
    sign_in(client)
    res = client.patch("/api/v1/account/profile", json={"displayName": "x" * 81})
    assert res.status_code == 422


def test_google_fills_a_blank_name_and_the_photo_but_not_a_chosen_name(google_claims):
    client = hosted_client()
    _google(client, link=False)
    me = client.get("/api/v1/me").json()
    assert me["displayName"] == "Rosa Diaz"
    assert me["avatarUrl"] == "https://lh3.googleusercontent.com/a/photo"

    client.patch("/api/v1/account/profile", json={"displayName": "Rosa"})
    client.cookies.clear()
    google_claims["name"] = "Rosa Diaz-Something"
    _google(client, link=False)
    assert client.get("/api/v1/me").json()["displayName"] == "Rosa"


def test_a_non_https_photo_is_ignored(google_claims):
    google_claims["picture"] = "http://example.com/photo.png"
    client = hosted_client()
    _google(client, link=False)
    assert client.get("/api/v1/me").json()["avatarUrl"] is None


# ── Sign-in methods ──────────────────────────────────────────────────────


def test_sign_in_methods_start_with_email_only(google_claims):
    client = hosted_client()
    sign_in(client, "writer@example.com")
    assert client.get("/api/v1/account/sign-in").json() == {
        "email": "writer@example.com",
        "googleAvailable": True,
        "googleLinked": False,
        "sessionCount": 1,
    }


def test_linking_google_adds_it_to_the_signed_in_writer(google_claims):
    client = hosted_client()
    user_id = sign_in(client, "writer@example.com")
    res = _google(client, link=True)
    assert res.headers["location"] == "/account?google=linked"
    state = client.get("/api/v1/account/sign-in").json()
    assert state["googleLinked"] is True
    # Still the same writer and the same session: nothing new signed in.
    assert client.get("/api/v1/me").json()["email"] == "writer@example.com"
    assert state["sessionCount"] == 1

    # Google now signs in to this account, though its address differs.
    other = hosted_client()
    _google(other, link=False)
    assert other.get("/api/v1/me").json()["email"] == "writer@example.com"
    with SessionLocal() as db:
        assert db.scalar(select(UserIdentityRow.user_id)) == user_id
        assert db.scalar(select(UserRow).where(UserRow.email == "someone@gmail.com")) is None


def test_a_google_account_already_used_by_another_writer_is_not_moved(google_claims):
    first = hosted_client()
    _google(first, link=False)  # someone@gmail.com signs up with Google
    second = hosted_client()
    sign_in(second, "writer@example.com")
    res = _google(second, link=True)
    assert res.headers["location"] == "/account?google=taken"
    assert second.get("/api/v1/account/sign-in").json()["googleLinked"] is False


def test_linking_needs_a_signed_in_writer(google_claims):
    client = hosted_client()
    res = _google(client, link=True)
    assert res.headers["location"].startswith("/signin?error=google")
    with SessionLocal() as db:
        assert db.scalar(select(UserIdentityRow)) is None


def test_unlinking_google_keeps_email_sign_in(google_claims):
    client = hosted_client()
    sign_in(client, "writer@example.com")
    _google(client, link=True)
    res = client.delete("/api/v1/account/sign-in/google")
    assert res.status_code == 200
    assert res.json()["googleLinked"] is False
    # Google no longer reaches this account; a Google sign-in makes its own.
    other = hosted_client()
    _google(other, link=False)
    assert other.get("/api/v1/me").json()["email"] == "someone@gmail.com"
    # And an email link still signs the writer in.
    assert sign_in(hosted_client(), "writer@example.com")


# ── Sessions ─────────────────────────────────────────────────────────────


def test_sign_out_everywhere_ends_every_session_of_this_writer_only(hosted):
    laptop, phone, someone_else = hosted_client(), hosted_client(), hosted_client()
    sign_in(laptop, "writer@example.com")
    sign_in(phone, "writer@example.com")
    sign_in(someone_else, "other@example.com")
    assert laptop.get("/api/v1/account/sign-in").json()["sessionCount"] == 2

    res = laptop.post("/api/v1/account/sessions/sign-out-everywhere")
    assert res.status_code == 204
    assert "Max-Age=0" in res.headers["set-cookie"]
    assert laptop.get("/api/v1/me").status_code == 401
    assert phone.get("/api/v1/me").status_code == 401
    assert someone_else.get("/api/v1/me").status_code == 200


# ── Local mode ───────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("PATCH", "/api/v1/account/profile"),
        ("GET", "/api/v1/account/sign-in"),
        ("DELETE", "/api/v1/account/sign-in/google"),
        ("POST", "/api/v1/account/sessions/sign-out-everywhere"),
    ],
)
def test_account_routes_are_hosted_only(monkeypatch, method, path):
    monkeypatch.delenv("TABLEREAD_MODE", raising=False)
    from fastapi.testclient import TestClient

    from main import app

    kwargs = {"json": {"displayName": "x"}} if method == "PATCH" else {}
    assert TestClient(app).request(method, path, **kwargs).status_code == 404
