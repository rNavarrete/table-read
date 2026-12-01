"""Shared helpers for hosted-mode tests (T12.1+): two writers, each with
their own signed-in client."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete

from auth import email as auth_email
from storage.db import Base, SessionLocal, engine
from storage.models import (
    ApiKeyRow,
    LoginTokenRow,
    SessionRow,
    UserIdentityRow,
    UserRow,
)

ORIGIN = "https://app.example.test"
# 32 bytes, base64: the host secret writers' keys are encrypted under.
MASTER_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
TEST_API_KEY = "sk-ant-api03-test-key-for-table-read-AbCd"


def clear_accounts() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        db.execute(delete(ApiKeyRow))
        db.execute(delete(UserIdentityRow))
        db.execute(delete(SessionRow))
        db.execute(delete(LoginTokenRow))
        db.execute(delete(UserRow))
        db.commit()
    auth_email._dev_links.clear()


def set_hosted(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TABLEREAD_MODE", "hosted")
    monkeypatch.setenv("TABLEREAD_APP_ORIGIN", ORIGIN)
    monkeypatch.setenv("TABLEREAD_DEV_AUTH", "1")
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.setenv("TABLEREAD_KEY_ENCRYPTION_KEY", MASTER_KEY)


def hosted_client() -> TestClient:
    from main import app

    # https so the Secure cookie is sent back, as a browser would.
    return TestClient(app, base_url="https://testserver", headers={"Origin": ORIGIN})


def dev_link(client: TestClient, email: str) -> str:
    return client.get("/api/v1/auth/dev-last-link", params={"email": email}).json()["link"]


def request_link(client: TestClient, email: str = "Writer@Example.com") -> str:
    res = client.post("/api/v1/auth/link", json={"email": email})
    assert res.status_code == 202, res.text
    return dev_link(client, email.lower()).split("#token=", 1)[1]


def sign_in(client: TestClient, email: str = "writer@example.com") -> str:
    """Signs `client` in and returns the writer's user id."""
    token = request_link(client, email)
    res = client.post("/api/v1/auth/verify", json={"token": token})
    assert res.status_code == 200, res.text
    from sqlalchemy import select

    with SessionLocal() as db:
        return db.scalar(select(UserRow.id).where(UserRow.email == email.lower()))


def give_key(client: TestClient, api_key: str = TEST_API_KEY) -> None:
    """Save a working key for `client`'s writer (validated by the dev
    transport that `TABLEREAD_DEV_AUTH=1` selects: no network)."""
    res = client.put("/api/v1/account/api-key", json={"apiKey": api_key})
    assert res.status_code == 200, res.text
