"""T12.1 sign-in: links, sessions, the Origin check, `/me` and the hosted
web app (sign-in design; build plan T12.1 acceptance)."""

from __future__ import annotations

import logging
from datetime import timedelta
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from auth import config
from auth import email as auth_email
from auth.service import hash_token
from main import app
from storage.db import Base, SessionLocal, engine
from storage.models import LoginTokenRow, SessionRow, UserRow, _utcnow

ORIGIN = "https://app.example.test"


@pytest.fixture(autouse=True)
def _clean_accounts():
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        db.execute(delete(SessionRow))
        db.execute(delete(LoginTokenRow))
        db.execute(delete(UserRow))
        db.commit()
    auth_email._dev_links.clear()
    yield


@pytest.fixture()
def hosted(monkeypatch):
    monkeypatch.setenv("TABLEREAD_MODE", "hosted")
    monkeypatch.setenv("TABLEREAD_APP_ORIGIN", ORIGIN)
    monkeypatch.setenv("TABLEREAD_DEV_AUTH", "1")
    monkeypatch.delenv("RESEND_API_KEY", raising=False)


def _client() -> TestClient:
    # https so the Secure cookie is sent back, as a browser would.
    return TestClient(app, base_url="https://testserver", headers={"Origin": ORIGIN})


def _request_link(client: TestClient, email: str = "Writer@Example.com") -> str:
    res = client.post("/api/v1/auth/link", json={"email": email})
    assert res.status_code == 202, res.text
    link = client.get(
        "/api/v1/auth/dev-last-link", params={"email": email.lower()}
    ).json()["link"]
    return link.split("#token=", 1)[1]


def _sign_in(client: TestClient, email: str = "writer@example.com") -> None:
    token = _request_link(client, email)
    res = client.post("/api/v1/auth/verify", json={"token": token})
    assert res.status_code == 200, res.text


def _dev_link(client: TestClient, email: str) -> str:
    return client.get("/api/v1/auth/dev-last-link", params={"email": email}).json()["link"]


# ── Modes ────────────────────────────────────────────────────────────────


def test_local_mode_is_unchanged_and_needs_no_sign_in():
    client = TestClient(app)
    assert client.get("/api/v1/projects").status_code == 200
    me = client.get("/api/v1/me").json()
    assert me["mode"] == "local"
    assert me["email"] is None
    assert me["hasApiKey"] is False


def test_unknown_mode_refuses(monkeypatch):
    monkeypatch.setenv("TABLEREAD_MODE", "hostd")
    with pytest.raises(RuntimeError):
        config.app_mode()


def test_hosted_startup_requires_origin_and_email(monkeypatch):
    monkeypatch.setenv("TABLEREAD_MODE", "hosted")
    monkeypatch.delenv("TABLEREAD_APP_ORIGIN", raising=False)
    monkeypatch.delenv("TABLEREAD_DEV_AUTH", raising=False)
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    with pytest.raises(RuntimeError) as exc:
        config.check_hosted_config()
    assert "TABLEREAD_APP_ORIGIN" in str(exc.value)
    assert "RESEND_API_KEY" in str(exc.value)

    monkeypatch.setenv("TABLEREAD_APP_ORIGIN", ORIGIN)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    config.check_hosted_config()


# ── Links ────────────────────────────────────────────────────────────────


def test_link_is_single_use(hosted):
    client = _client()
    token = _request_link(client)
    assert client.post("/api/v1/auth/peek", json={"token": token}).json() == {
        "email": "writer@example.com"
    }
    first = client.post("/api/v1/auth/verify", json={"token": token})
    assert first.status_code == 200
    assert first.json()["email"] == "writer@example.com"

    again = client.post("/api/v1/auth/verify", json={"token": token})
    assert again.status_code == 400
    assert again.json()["error"]["code"] == "SIGN_IN_LINK_EXPIRED"
    assert client.post("/api/v1/auth/peek", json={"token": token}).status_code == 400


def test_peek_changes_nothing(hosted):
    """An email scanner opening the confirm page can't use the link up."""
    client = _client()
    token = _request_link(client)
    for _ in range(3):
        assert client.post("/api/v1/auth/peek", json={"token": token}).status_code == 200
    assert client.post("/api/v1/auth/verify", json={"token": token}).status_code == 200


def test_link_expires_after_15_minutes(hosted):
    client = _client()
    token = _request_link(client)
    with SessionLocal() as db:
        row = db.get(LoginTokenRow, hash_token(token))
        assert row.expires_at - row.created_at == timedelta(minutes=15)
        row.expires_at = _utcnow() - timedelta(seconds=1)
        db.commit()
    res = client.post("/api/v1/auth/verify", json={"token": token})
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "SIGN_IN_LINK_EXPIRED"


def test_unknown_token_is_refused(hosted):
    res = _client().post("/api/v1/auth/verify", json={"token": "not-a-real-token"})
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "SIGN_IN_LINK_EXPIRED"


def test_only_token_hashes_are_stored(hosted):
    client = _client()
    token = _request_link(client)
    client.post("/api/v1/auth/verify", json={"token": token})
    session_token = client.cookies.get("tr_session")
    with SessionLocal() as db:
        hashes = set(db.scalars(select(LoginTokenRow.token_hash))) | set(
            db.scalars(select(SessionRow.token_hash))
        )
    assert token not in hashes and session_token not in hashes
    assert hash_token(token) in hashes and hash_token(session_token) in hashes


def test_no_account_enumeration(hosted):
    client = _client()
    _sign_in(client, "known@example.com")
    fresh = _client()
    known = fresh.post("/api/v1/auth/link", json={"email": "known@example.com"})
    unknown = fresh.post("/api/v1/auth/link", json={"email": "nobody@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.content == unknown.content


def test_link_request_creates_no_account(hosted):
    _request_link(_client(), "typo@example.com")
    with SessionLocal() as db:
        assert db.scalar(select(UserRow)) is None


def test_open_sign_up_creates_the_account_on_first_sign_in(hosted):
    _sign_in(_client(), "new@example.com")
    with SessionLocal() as db:
        user = db.scalar(select(UserRow).where(UserRow.email == "new@example.com"))
        assert user is not None and user.last_sign_in_at is not None


def test_invalid_email_is_refused(hosted):
    res = _client().post("/api/v1/auth/link", json={"email": "not an email"})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION"


def test_throttles_links_per_email(hosted):
    client = _client()
    for _ in range(config.LINKS_PER_EMAIL_PER_HOUR):
        assert client.post("/api/v1/auth/link", json={"email": "a@example.com"}).status_code == 202
    res = client.post("/api/v1/auth/link", json={"email": "a@example.com"})
    assert res.status_code == 429
    assert res.json()["error"]["code"] == "SIGN_IN_THROTTLED"
    # Another address from a different IP is unaffected.
    with SessionLocal() as db:
        db.execute(
            LoginTokenRow.__table__.update().values(requester_ip="203.0.113.9")
        )
        db.commit()
    assert client.post("/api/v1/auth/link", json={"email": "b@example.com"}).status_code == 202


def test_throttle_window_is_an_hour(hosted):
    client = _client()
    for _ in range(config.LINKS_PER_EMAIL_PER_HOUR):
        client.post("/api/v1/auth/link", json={"email": "a@example.com"})
    with SessionLocal() as db:
        db.execute(
            LoginTokenRow.__table__.update().values(
                created_at=_utcnow() - timedelta(hours=1, seconds=1)
            )
        )
        db.commit()
    assert client.post("/api/v1/auth/link", json={"email": "a@example.com"}).status_code == 202


def test_throttles_links_per_ip(hosted):
    client = _client()
    for i in range(config.LINKS_PER_IP_PER_HOUR):
        res = client.post("/api/v1/auth/link", json={"email": f"w{i}@example.com"})
        assert res.status_code == 202
    res = client.post("/api/v1/auth/link", json={"email": "one-more@example.com"})
    assert res.status_code == 429


def test_dev_link_endpoint_refuses_in_hosted_mode(monkeypatch):
    monkeypatch.setenv("TABLEREAD_MODE", "hosted")
    monkeypatch.setenv("TABLEREAD_APP_ORIGIN", ORIGIN)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.delenv("TABLEREAD_DEV_AUTH", raising=False)
    sent: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(200, json={"id": "email-1"})

    monkeypatch.setattr(auth_email, "transport_factory", lambda: httpx.MockTransport(handler))
    client = _client()
    assert client.post("/api/v1/auth/link", json={"email": "w@example.com"}).status_code == 202
    res = client.get("/api/v1/auth/dev-last-link", params={"email": "w@example.com"})
    assert res.status_code == 404
    assert len(sent) == 1
    assert sent[0].url == httpx.URL(auth_email.RESEND_URL)
    assert sent[0].headers["authorization"] == "Bearer re_test"


def test_email_failure_is_reported_without_the_link(monkeypatch, caplog):
    monkeypatch.setenv("TABLEREAD_MODE", "hosted")
    monkeypatch.setenv("TABLEREAD_APP_ORIGIN", ORIGIN)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.delenv("TABLEREAD_DEV_AUTH", raising=False)
    monkeypatch.setattr(
        auth_email,
        "transport_factory",
        lambda: httpx.MockTransport(lambda r: httpx.Response(500, json={})),
    )
    caplog.set_level(logging.DEBUG)
    res = _client().post("/api/v1/auth/link", json={"email": "w@example.com"})
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "EMAIL_UNAVAILABLE"
    assert "#token=" not in caplog.text and "w@example.com" not in caplog.text


def test_link_and_token_never_logged(hosted, caplog):
    caplog.set_level(logging.DEBUG)
    client = _client()
    token = _request_link(client)
    client.post("/api/v1/auth/peek", json={"token": token})
    client.post("/api/v1/auth/verify", json={"token": token})
    session_token = client.cookies.get("tr_session")
    client.get("/api/v1/me")
    assert token not in caplog.text
    assert session_token not in caplog.text


def test_link_points_at_the_confirm_page_with_a_fragment(hosted):
    client = _client()
    client.post("/api/v1/auth/link", json={"email": "w@example.com"})
    link = _dev_link(client, "w@example.com")
    parts = urlsplit(link)
    assert f"{parts.scheme}://{parts.netloc}" == ORIGIN
    assert parts.path == "/signin/confirm"
    assert parts.query == ""
    assert parts.fragment.startswith("token=")


# ── Sessions ─────────────────────────────────────────────────────────────


def test_session_cookie_flags(hosted):
    client = _client()
    token = _request_link(client)
    res = client.post("/api/v1/auth/verify", json={"token": token})
    cookie = res.headers["set-cookie"]
    assert cookie.startswith("tr_session=")
    lowered = cookie.lower()
    for flag in ("httponly", "secure", "samesite=lax", "path=/", f"max-age={30 * 24 * 3600}"):
        assert flag in lowered


def test_session_cookie_is_not_secure_in_local_mode(monkeypatch):
    client = TestClient(app)
    client.post("/api/v1/auth/link", json={"email": "w@example.com"})
    link = _dev_link(client, "w@example.com")
    res = client.post("/api/v1/auth/verify", json={"token": link.split("#token=")[1]})
    assert "secure" not in res.headers["set-cookie"].lower()


def test_hosted_api_needs_a_session(hosted):
    client = _client()
    res = client.get("/api/v1/projects")
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "UNAUTHENTICATED"
    assert client.get("/api/v1/me").status_code == 401
    # Health stays public.
    assert client.get("/api/v1/health").status_code == 200
    assert client.get("/health").status_code == 200

    _sign_in(client)
    assert client.get("/api/v1/projects").status_code == 200
    me = client.get("/api/v1/me").json()
    assert me == {
        "mode": "hosted",
        "email": "writer@example.com",
        "hasApiKey": False,
        "keyHint": None,
        "llmMode": me["llmMode"],
    }


def test_session_expires_after_30_days(hosted):
    client = _client()
    _sign_in(client)
    with SessionLocal() as db:
        row = db.scalar(select(SessionRow))
        assert row.expires_at - row.created_at == timedelta(days=30)
        row.expires_at = _utcnow() - timedelta(seconds=1)
        db.commit()
    res = client.get("/api/v1/me")
    assert res.status_code == 401
    assert "max-age=0" in res.headers["set-cookie"].lower()


def test_session_slides_on_use(hosted):
    client = _client()
    _sign_in(client)
    old = _utcnow() - timedelta(days=10)
    with SessionLocal() as db:
        row = db.scalar(select(SessionRow))
        row.last_seen_at = old
        row.expires_at = old + timedelta(days=30)
        db.commit()
    res = client.get("/api/v1/me")
    assert res.status_code == 200
    assert "tr_session=" in res.headers["set-cookie"]
    with SessionLocal() as db:
        row = db.scalar(select(SessionRow))
        assert row.expires_at > _utcnow() + timedelta(days=29)

    # Within the slide interval nothing is rewritten.
    again = client.get("/api/v1/me")
    assert "set-cookie" not in again.headers


def test_sign_out(hosted):
    client = _client()
    _sign_in(client)
    session_token = client.cookies.get("tr_session")
    res = client.post("/api/v1/auth/signout")
    assert res.status_code == 204
    assert "max-age=0" in res.headers["set-cookie"].lower()
    with SessionLocal() as db:
        assert db.get(SessionRow, hash_token(session_token)) is None
    # The old cookie no longer works even if a browser kept it.
    replay = _client()
    replay.cookies.set("tr_session", session_token)
    assert replay.get("/api/v1/me").status_code == 401


def test_two_writers_have_separate_sessions(hosted):
    a, b = _client(), _client()
    _sign_in(a, "a@example.com")
    _sign_in(b, "b@example.com")
    assert a.get("/api/v1/me").json()["email"] == "a@example.com"
    assert b.get("/api/v1/me").json()["email"] == "b@example.com"


# ── Origin check ─────────────────────────────────────────────────────────


@pytest.mark.parametrize("origin", [None, "https://evil.example", "http://app.example.test"])
def test_writes_from_another_origin_are_refused(hosted, origin):
    client = _client()
    _sign_in(client)
    headers = {"Origin": origin} if origin else {}
    if origin is None:
        client.headers.pop("Origin")
    for method, path in (
        ("POST", "/api/v1/projects"),
        ("PATCH", "/api/v1/projects/p"),
        ("DELETE", "/api/v1/projects/p"),
        ("POST", "/api/v1/auth/verify"),
        ("POST", "/api/v1/auth/link"),
    ):
        res = client.request(method, path, headers=headers, json={})
        assert res.status_code == 403, (method, path)
        assert res.json()["error"]["code"] == "FORBIDDEN_ORIGIN"


def test_reads_need_no_origin(hosted):
    client = _client()
    _sign_in(client)
    client.headers.pop("Origin")
    assert client.get("/api/v1/projects").status_code == 200


def test_local_mode_has_no_origin_check():
    client = TestClient(app)
    res = client.post(
        "/api/v1/auth/link", json={"email": "w@example.com"}, headers={"Origin": "https://x"}
    )
    assert res.status_code == 202


# ── Hosted web app ───────────────────────────────────────────────────────


@pytest.fixture()
def web_dist(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<!doctype html><title>Table Read</title>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log('hi')")
    monkeypatch.setenv("TABLEREAD_WEB_DIST", str(tmp_path))
    return tmp_path


def test_hosted_serves_the_built_app(hosted, web_dist):
    client = _client()
    assert client.get("/assets/app.js").text == "console.log('hi')"
    signin = client.get("/signin")
    assert signin.status_code == 200 and "Table Read" in signin.text
    assert client.get("/signin/confirm").status_code == 200


def test_signed_out_page_load_goes_to_sign_in(hosted, web_dist):
    client = _client()
    res = client.get("/plan?project=p-1", follow_redirects=False)
    assert res.status_code == 303
    assert res.headers["location"] == "/signin?next=%2Fplan%3Fproject%3Dp-1"

    _sign_in(client)
    res = client.get("/plan?project=p-1", follow_redirects=False)
    assert res.status_code == 200
    assert "Table Read" in res.text


def test_built_files_cannot_escape_dist(hosted, web_dist):
    (web_dist.parent / "secret.txt").write_text("nope")
    client = _client()
    _sign_in(client)
    res = client.get("/..%2Fsecret.txt")
    assert "nope" not in res.text


def test_unknown_api_path_is_still_404(hosted, web_dist):
    client = _client()
    _sign_in(client)
    assert client.get("/api/v1/nope").status_code == 404


def test_local_mode_serves_no_pages(web_dist):
    assert TestClient(app).get("/signin").status_code == 404
