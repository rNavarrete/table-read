"""Users, sessions and sign-in links (sign-in design, T12.1 "Flow").

Tokens are 32 random bytes from `secrets`; only their SHA-256 is stored, in
`login_tokens` and `sessions`. Nothing here logs a token, a link or an email
address.
"""

from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from auth import config
from storage.models import LoginTokenRow, SessionRow, UserRow, _utcnow

# Deliberately loose: one @, something on each side, a dot in the domain.
# The email itself is the real check.
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@dataclass(frozen=True)
class SignedInUser:
    id: str
    # None only for local mode's implicit writer (auth.deps.LOCAL_USER).
    email: str | None


@dataclass(frozen=True)
class NewSession:
    user: SignedInUser
    token: str


@dataclass(frozen=True)
class SessionCheck:
    user: SignedInUser
    # True when the expiry just slid forward, so the cookie should too.
    refreshed: bool


class InvalidEmail(Exception):
    pass


class Throttled(Exception):
    pass


class LinkExpired(Exception):
    """Unknown, used or expired: the writer sees one message for all three."""


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    if len(email) > 254 or not _EMAIL_RE.match(email):
        raise InvalidEmail()
    return email


def create_login_link(db: Session, email: str, requester_ip: str | None) -> str:
    """Store a hashed one-time token and return the link to email.

    Throttled at 5 links per address and 20 per IP per rolling hour, counted
    from `login_tokens`. The answer is the same whether or not the address
    has an account: no user row is read or written here. The account is
    created when the link is used (`verify_link`).
    """
    now = _utcnow()
    hour_ago = now - _hour()
    per_email = db.scalar(
        select(func.count())
        .select_from(LoginTokenRow)
        .where(LoginTokenRow.user_email == email, LoginTokenRow.created_at > hour_ago)
    )
    if per_email >= config.LINKS_PER_EMAIL_PER_HOUR:
        raise Throttled()
    if requester_ip:
        per_ip = db.scalar(
            select(func.count())
            .select_from(LoginTokenRow)
            .where(
                LoginTokenRow.requester_ip == requester_ip,
                LoginTokenRow.created_at > hour_ago,
            )
        )
        if per_ip >= config.LINKS_PER_IP_PER_HOUR:
            raise Throttled()

    token = new_token()
    db.add(
        LoginTokenRow(
            token_hash=hash_token(token),
            user_email=email,
            requester_ip=requester_ip,
            created_at=now,
            expires_at=now + config.LINK_TTL,
        )
    )
    db.commit()
    # A fragment, not a query string: the browser never sends it to the
    # server, so the token can't land in an access log or a proxy's log.
    return f"{config.app_origin()}/signin/confirm#token={token}"


def _live_token(db: Session, token: str) -> LoginTokenRow:
    row = db.get(LoginTokenRow, hash_token(token))
    if row is None or row.used_at is not None or row.expires_at <= _utcnow():
        raise LinkExpired()
    return row


def peek_link(db: Session, token: str) -> str:
    """The address a live link was sent to. Changes nothing, so an email
    scanner opening the confirm page can't use the link up."""
    return _live_token(db, token).user_email


def verify_link(db: Session, token: str) -> NewSession:
    """Use the link once: mark it used, find or create the writer, and start
    a session. The mark is a compare-and-set, so two clicks racing each
    other can't both sign in."""
    now = _utcnow()
    token_hash = hash_token(token)
    result = db.execute(
        update(LoginTokenRow)
        .where(
            LoginTokenRow.token_hash == token_hash,
            LoginTokenRow.used_at.is_(None),
            LoginTokenRow.expires_at > now,
        )
        .values(used_at=now)
    )
    if result.rowcount != 1:
        db.rollback()
        raise LinkExpired()
    email = db.get(LoginTokenRow, token_hash).user_email

    user = db.scalar(select(UserRow).where(UserRow.email == email))
    if user is None:
        # Open sign-up (owner decision 2).
        user = UserRow(id=f"user-{uuid.uuid4().hex}", email=email, created_at=now)
        db.add(user)
    user.last_sign_in_at = now

    session_token = new_token()
    db.add(
        SessionRow(
            token_hash=hash_token(session_token),
            user_id=user.id,
            created_at=now,
            expires_at=now + config.SESSION_TTL,
            last_seen_at=now,
        )
    )
    db.commit()
    return NewSession(user=SignedInUser(id=user.id, email=user.email), token=session_token)


def check_session(db: Session, token: str | None) -> SessionCheck | None:
    """The writer behind a session cookie, or None. Slides the expiry
    forward (at most once per `SESSION_SLIDE_INTERVAL`)."""
    if not token:
        return None
    row = db.get(SessionRow, hash_token(token))
    now = _utcnow()
    if row is None or row.expires_at <= now:
        return None
    user = db.get(UserRow, row.user_id)
    if user is None:
        return None
    refreshed = False
    if now - row.last_seen_at >= config.SESSION_SLIDE_INTERVAL:
        row.last_seen_at = now
        row.expires_at = now + config.SESSION_TTL
        db.commit()
        refreshed = True
    return SessionCheck(user=SignedInUser(id=user.id, email=user.email), refreshed=refreshed)


def end_session(db: Session, token: str | None) -> None:
    if not token:
        return
    row = db.get(SessionRow, hash_token(token))
    if row is not None:
        db.delete(row)
        db.commit()


def _hour() -> timedelta:
    return timedelta(hours=1)


__all__ = [
    "InvalidEmail",
    "LinkExpired",
    "NewSession",
    "SessionCheck",
    "SignedInUser",
    "Throttled",
    "check_session",
    "create_login_link",
    "end_session",
    "hash_token",
    "normalize_email",
    "peek_link",
    "verify_link",
]
