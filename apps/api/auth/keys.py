"""Your own Anthropic API key (sign-in design, T12.3).

Stored encrypted with AES-GCM under the host secret
`TABLEREAD_KEY_ENCRYPTION_KEY` (32 bytes, base64 or hex). The ciphertext is
`version byte + 12-byte nonce + ciphertext and tag`, with the writer's id as
associated data, so a row copied onto another writer fails to decrypt. A key
that can't be decrypted (a wrong or rotated master key) fails closed: it is
marked invalid and the writer is asked to add it again. Nothing falls back
to plain text.

The key never enters a log line, an error message or a response: only its
last 4 characters (`key_hint`) leave this module.
"""

from __future__ import annotations

import base64
import binascii
import logging
import os
import secrets
from collections.abc import Callable
from dataclasses import dataclass

import httpx
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy.orm import Session

from auth import config
from schemas import ApiKeyStatus as KeyStatus
from storage.models import ApiKeyRow, _utcnow

_logger = logging.getLogger("auth.keys")

ENCRYPTION_KEY_VAR = "TABLEREAD_KEY_ENCRYPTION_KEY"
KEY_VERSION = 1
MODELS_URL = "https://api.anthropic.com/v1/models"
ANTHROPIC_VERSION = "2023-06-01"


class MasterKeyMissing(Exception):
    pass


class KeyRejected(Exception):
    """Anthropic answered 401 for this key."""


class KeyUnreadable(Exception):
    """The stored key can't be decrypted with the current master key."""


@dataclass(frozen=True)
class SavedKey:
    hint: str
    validated: bool


def master_key() -> bytes:
    raw = os.environ.get(ENCRYPTION_KEY_VAR, "").strip()
    if not raw:
        raise MasterKeyMissing(f"{ENCRYPTION_KEY_VAR} is not set")
    candidates: list[bytes] = []
    try:
        candidates.append(bytes.fromhex(raw))
    except ValueError:
        pass
    for decode in (base64.b64decode, base64.urlsafe_b64decode):
        try:
            candidates.append(decode(raw + "=" * (-len(raw) % 4)))
        except (binascii.Error, ValueError):
            pass
    for candidate in candidates:
        if len(candidate) == 32:
            return candidate
    raise MasterKeyMissing(f"{ENCRYPTION_KEY_VAR} must be 32 bytes, base64 or hex")


def encrypt(user_id: str, api_key: str) -> bytes:
    nonce = secrets.token_bytes(12)
    sealed = AESGCM(master_key()).encrypt(nonce, api_key.encode("utf-8"), user_id.encode())
    return bytes([KEY_VERSION]) + nonce + sealed


def decrypt(user_id: str, blob: bytes) -> str:
    if not blob or blob[0] != KEY_VERSION:
        raise KeyUnreadable()
    try:
        plain = AESGCM(master_key()).decrypt(blob[1:13], blob[13:], user_id.encode())
    except (InvalidTag, ValueError, MasterKeyMissing):
        raise KeyUnreadable() from None
    return plain.decode("utf-8")


def hint_for(api_key: str) -> str:
    return api_key[-4:]


def normalize(raw: str) -> str | None:
    key = raw.strip()
    if not 20 <= len(key) <= 300 or any(ch.isspace() for ch in key):
        return None
    return key


# Overridable in tests with an `httpx.MockTransport`; production uses the
# default transport.
transport_factory: Callable[[], httpx.BaseTransport | None] = lambda: None  # noqa: E731


def _dev_transport() -> httpx.BaseTransport:
    """The hosted e2e (`TABLEREAD_DEV_AUTH=1`) never reaches Anthropic: a key
    containing "invalid" is refused, any other is accepted."""

    def handler(request: httpx.Request) -> httpx.Response:
        if "invalid" in request.headers.get("x-api-key", ""):
            return httpx.Response(401, json={"type": "error"})
        return httpx.Response(200, json={"data": []})

    return httpx.MockTransport(handler)


def validate(api_key: str) -> bool:
    """Check the key with the Models API, which uses no tokens.

    Raises `KeyRejected` on 401. Returns True when Anthropic accepted it,
    False when it couldn't be checked (network, rate limit, outage), in
    which case the key is saved with a warning.
    """
    transport = _dev_transport() if config.dev_auth_enabled() else transport_factory()
    try:
        with httpx.Client(transport=transport, timeout=10.0) as client:
            response = client.get(
                MODELS_URL,
                params={"limit": 1},
                headers={"x-api-key": api_key, "anthropic-version": ANTHROPIC_VERSION},
            )
    except httpx.HTTPError as exc:
        _logger.warning("api key check failed: %s", type(exc).__name__)
        return False
    if response.status_code == 401:
        raise KeyRejected()
    if response.status_code >= 300:
        _logger.warning("api key check failed: status %s", response.status_code)
        return False
    return True


# What an AI action says to a hosted writer without a working key (T12.4).
KEY_REQUIRED_MESSAGE = "Add your Anthropic API key in Settings to use this."


def _stop_running_work(user_id: str) -> None:
    """A new or removed key stops this writer's imports and map runs at
    their next step (T12.4)."""
    from llm import writer_client

    writer_client.stop_writer(user_id)


def record_status(user_id: str, status: str) -> None:
    """What a call showed about the key: rejected, out of credits, or
    working again (T12.4). Its own session, as calls run outside requests."""
    from storage.db import SessionLocal

    with SessionLocal() as db:
        row = db.get(ApiKeyRow, user_id)
        if row is not None and row.status != status:
            row.status = status
            if status == KeyStatus.ok:
                row.last_validated_at = _utcnow()
            db.commit()


def save_key(session: Session, user_id: str, api_key: str) -> SavedKey:
    """Validate, encrypt and store (replacing any earlier key)."""
    validated = validate(api_key)
    now = _utcnow()
    row = session.get(ApiKeyRow, user_id)
    if row is None:
        row = ApiKeyRow(user_id=user_id, ciphertext=b"", key_hint="")
        session.add(row)
    row.ciphertext = encrypt(user_id, api_key)
    row.key_hint = hint_for(api_key)
    row.status = KeyStatus.ok
    row.created_at = now
    row.last_validated_at = now if validated else None
    session.commit()
    _stop_running_work(user_id)
    return SavedKey(hint=row.key_hint, validated=validated)


def remove_key(session: Session, user_id: str) -> None:
    row = session.get(ApiKeyRow, user_id)
    if row is not None:
        session.delete(row)
        session.commit()
    _stop_running_work(user_id)


def key_row(session: Session, user_id: str) -> ApiKeyRow | None:
    return session.get(ApiKeyRow, user_id)


def has_working_key(session: Session, user_id: str) -> bool:
    row = session.get(ApiKeyRow, user_id)
    return row is not None and row.status != KeyStatus.invalid


def load_key(session: Session, user_id: str) -> str | None:
    """The writer's plain key, for building their client (T12.4). A key that
    can't be decrypted is marked invalid and None is returned."""
    row = session.get(ApiKeyRow, user_id)
    if row is None:
        return None
    try:
        return decrypt(user_id, row.ciphertext)
    except KeyUnreadable:
        _logger.warning("stored api key could not be decrypted; marked invalid")
        row.status = KeyStatus.invalid
        session.commit()
        return None


def _install_status_recorder() -> None:
    from llm import writer_client

    writer_client.status_recorder = record_status


_install_status_recorder()
