"""Continue with Google (accounts design, "Google sign-in"): the OIDC code
flow with PKCE and state, account linking by verified email, and the fake
Google the hosted e2e uses. No test talks to Google: the real token endpoint
is an `httpx.MockTransport`."""

from __future__ import annotations

import base64
import json
import logging
import time
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from hosted_helpers import clear_accounts, give_key, hosted_client, set_hosted, sign_in
from sqlalchemy import select

from auth import config, google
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


def _id_token(**claims) -> str:
    def part(obj) -> str:
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=").decode()

    base = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "exp": int(time.time()) + 300,
        "sub": "google-sub-1",
        "email": "writer@gmail.com",
        "email_verified": True,
    }
    base.update(claims)
    return f"{part({'alg': 'RS256'})}.{part(base)}.sig"


@pytest.fixture()
def real_google(hosted, monkeypatch):
    """A configured Google client whose token endpoint is mocked. Returns
    the list of token requests seen, and a dict to set the next ID token."""
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "shh")
    seen: list[dict] = []
    reply: dict = {"status": 200, "claims": {}}

    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == google.TOKEN_URL
        seen.append({k: v[0] for k, v in parse_qs(request.content.decode()).items()})
        if reply["status"] != 200:
            return httpx.Response(reply["status"], json={"error": "invalid_grant"})
        return httpx.Response(200, json={"id_token": _id_token(**reply["claims"])})

    monkeypatch.setattr(
        google, "transport_factory", lambda: httpx.MockTransport(handler)
    )
    return seen, reply


def _start(client, next_path: str = "/projects/proj-1"):
    res = client.get(
        "/api/v1/auth/google/start", params={"next": next_path}, follow_redirects=False
    )
    assert res.status_code == 303, res.text
    return res, parse_qs(urlsplit(res.headers["location"]).query)


def _callback(client, **params):
    return client.get(
        "/api/v1/auth/google/callback", params=params, follow_redirects=False
    )


def _user(email: str):
    with SessionLocal() as db:
        return db.scalar(select(UserRow).where(UserRow.email == email))


# ── Offered only where it works ──────────────────────────────────────────


def test_local_mode_offers_no_google(monkeypatch):
    monkeypatch.delenv("TABLEREAD_MODE", raising=False)
    from fastapi.testclient import TestClient

    from main import app

    client = TestClient(app)
    assert client.get("/api/v1/auth/methods").json() == {"google": False}
    assert client.get("/api/v1/auth/google/start").status_code == 404


def test_hosted_without_a_client_or_dev_auth_offers_no_google(hosted, monkeypatch):
    monkeypatch.delenv("TABLEREAD_DEV_AUTH")
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    client = hosted_client()
    assert client.get("/api/v1/auth/methods").json() == {"google": False}
    assert client.get("/api/v1/auth/google/start").status_code == 404


def test_a_configured_client_is_offered_signed_out(real_google):
    client = hosted_client()
    assert client.get("/api/v1/auth/methods").json() == {"google": True}


def test_half_a_google_client_refuses_to_start(hosted, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    with pytest.raises(RuntimeError, match="GOOGLE_CLIENT_SECRET"):
        config.check_hosted_config()


# ── The real flow, token endpoint mocked ─────────────────────────────────


def test_start_sends_the_writer_to_google_with_pkce_and_state(real_google):
    client = hosted_client()
    res, query = _start(client)
    assert res.headers["location"].startswith(google.AUTHORIZE_URL + "?")
    assert query["client_id"] == [CLIENT_ID]
    assert query["redirect_uri"] == [
        "https://app.example.test/api/v1/auth/google/callback"
    ]
    assert query["scope"] == ["openid email profile"]
    assert query["code_challenge_method"] == ["S256"]
    cookie = res.headers["set-cookie"]
    assert cookie.startswith("tr_google=")
    for flag in ("HttpOnly", "Secure", "SameSite=Lax", "Path=/api/v1/auth/google"):
        assert flag in cookie
    flow = google.read_flow(client.cookies.get("tr_google"))
    assert query["state"] == [flow.state]
    assert query["code_challenge"] == [google.code_challenge(flow.verifier)]


def test_callback_signs_in_a_new_writer_and_asks_for_a_key(real_google):
    seen, _ = real_google
    client = hosted_client()
    _, query = _start(client)
    flow = google.read_flow(client.cookies.get("tr_google"))
    res = _callback(client, code="auth-code", state=query["state"][0])

    assert res.status_code == 303
    assert res.headers["location"] == (
        "/settings?needsKey=1&next=%2Fprojects%2Fproj-1"
    )
    assert seen == [
        {
            "grant_type": "authorization_code",
            "code": "auth-code",
            "redirect_uri": "https://app.example.test/api/v1/auth/google/callback",
            "client_id": CLIENT_ID,
            "client_secret": "shh",
            "code_verifier": flow.verifier,
        }
    ]
    me = client.get("/api/v1/me").json()
    assert me["email"] == "writer@gmail.com"
    assert "tr_google" not in client.cookies  # the flow cookie is cleared


def test_a_writer_with_a_key_goes_straight_to_next(real_google):
    client = hosted_client()
    sign_in(client, "writer@gmail.com")
    give_key(client)
    client.cookies.clear()
    _, query = _start(client)
    res = _callback(client, code="c", state=query["state"][0])
    assert res.headers["location"] == "/projects/proj-1"


def test_a_verified_google_email_joins_the_existing_account(real_google):
    client = hosted_client()
    user_id = sign_in(client, "writer@gmail.com")
    client.cookies.clear()
    _, query = _start(client)
    _callback(client, code="c", state=query["state"][0])
    assert client.get("/api/v1/me").json()["email"] == "writer@gmail.com"
    with SessionLocal() as db:
        identity = db.scalar(select(UserIdentityRow))
        assert identity.user_id == user_id
        assert identity.provider == "google"
        assert identity.subject == "google-sub-1"


def test_the_google_id_not_the_email_decides_the_account(real_google):
    _, reply = real_google
    client = hosted_client()
    _, query = _start(client)
    _callback(client, code="c", state=query["state"][0])
    first = _user("writer@gmail.com").id

    # Same Google account, new Gmail address: same Table Read account.
    reply["claims"] = {"email": "renamed@gmail.com"}
    client.cookies.clear()
    _, query = _start(client)
    _callback(client, code="c", state=query["state"][0])
    assert _user("renamed@gmail.com") is None
    with SessionLocal() as db:
        assert db.scalar(select(UserIdentityRow.user_id)) == first


def test_an_unverified_google_email_cannot_claim_an_account(real_google):
    _, reply = real_google
    client = hosted_client()
    sign_in(client, "writer@gmail.com")
    client.cookies.clear()
    reply["claims"] = {"email_verified": False}
    _, query = _start(client)
    res = _callback(client, code="c", state=query["state"][0])
    assert res.headers["location"].startswith("/signin?error=google")
    assert client.get("/api/v1/me").status_code == 401
    with SessionLocal() as db:
        assert db.scalar(select(UserIdentityRow)) is None


@pytest.mark.parametrize(
    "claims",
    [
        {"aud": "someone-else"},
        {"iss": "https://evil.example"},
        {"exp": int(time.time()) - 10},
        {"sub": ""},
    ],
)
def test_an_id_token_for_someone_else_is_refused(real_google, claims):
    _, reply = real_google
    reply["claims"] = claims
    client = hosted_client()
    _, query = _start(client)
    res = _callback(client, code="c", state=query["state"][0])
    assert res.headers["location"].startswith("/signin?error=google")
    assert client.get("/api/v1/me").status_code == 401


def test_a_wrong_state_never_reaches_google(real_google):
    seen, _ = real_google
    client = hosted_client()
    _start(client)
    res = _callback(client, code="c", state="forged")
    assert res.headers["location"] == "/signin?error=google&next=%2Fprojects%2Fproj-1"
    assert seen == []
    assert client.get("/api/v1/me").status_code == 401


def test_a_callback_without_the_flow_cookie_is_refused(real_google):
    seen, _ = real_google
    client = hosted_client()
    _, query = _start(client)
    client.cookies.clear()
    res = _callback(client, code="c", state=query["state"][0])
    assert res.headers["location"].startswith("/signin?error=google")
    assert seen == []


def test_cancelling_at_google_returns_to_sign_in(real_google):
    client = hosted_client()
    _, query = _start(client)
    res = _callback(client, error="access_denied", state=query["state"][0])
    assert res.headers["location"].startswith("/signin?error=google")


def test_a_failing_token_endpoint_returns_to_sign_in(real_google, caplog):
    _, reply = real_google
    reply["status"] = 400
    client = hosted_client()
    _, query = _start(client)
    with caplog.at_level(logging.DEBUG):
        res = _callback(client, code="secret-code", state=query["state"][0])
    assert res.headers["location"].startswith("/signin?error=google")
    # The test client logs its own request URL; everything the server logs
    # must hold neither the code nor the address.
    server_lines = [
        r.getMessage() for r in caplog.records if r.name != "httpx2"
    ]
    assert server_lines
    assert not any("secret-code" in line for line in server_lines)
    assert not any("writer@gmail.com" in line for line in server_lines)


@pytest.mark.parametrize(
    "raw",
    ["https://evil.example", "//evil.example", "/\\evil.example", "/signin", "/api/v1/me"],
)
def test_next_never_leaves_the_app(real_google, raw):
    client = hosted_client()
    _start(client, raw)
    assert google.read_flow(client.cookies.get("tr_google")).next_path == "/projects"


def test_signed_in_routes_stay_closed_to_a_signed_out_caller(real_google):
    client = hosted_client()
    assert client.get("/api/v1/projects").status_code == 401


# ── The fake Google (hosted e2e only) ────────────────────────────────────


def test_the_fake_google_signs_in_with_pkce_checked(hosted):
    client = hosted_client()
    assert client.get("/api/v1/auth/methods").json() == {"google": True}
    res, query = _start(client)
    assert res.headers["location"].startswith(google.DEV_AUTHORIZE_PATH + "?")
    page = client.get(res.headers["location"])
    assert "Fake Google" in page.text
    res = client.get(
        google.DEV_AUTHORIZE_PATH,
        params={
            "state": query["state"][0],
            "code_challenge": query["code_challenge"][0],
            "email": "fake@example.com",
            "verified": "1",
        },
        follow_redirects=False,
    )
    callback = urlsplit(res.headers["location"])
    res = client.get(
        callback.path + "?" + callback.query, follow_redirects=False
    )
    assert res.status_code == 303
    assert client.get("/api/v1/me").json()["email"] == "fake@example.com"


def test_a_fake_code_with_the_wrong_challenge_is_refused(hosted):
    client = hosted_client()
    _, query = _start(client)
    code = google.dev_code("fake@example.com", verified=True, challenge="wrong")
    res = _callback(client, code=code, state=query["state"][0])
    assert res.headers["location"].startswith("/signin?error=google")


def test_the_fake_google_is_off_when_a_real_client_is_set(real_google):
    client = hosted_client()
    res = client.get(
        google.DEV_AUTHORIZE_PATH, params={"state": "s", "code_challenge": "c"}
    )
    assert res.status_code == 404
