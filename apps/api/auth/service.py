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
from datetime import datetime, timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from auth import config
from storage.models import LoginTokenRow, SessionRow, UserIdentityRow, UserRow, _utcnow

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

    user = _user_for_email(db, email, now)
    return _start_session(db, user, now)


def _user_for_email(db: Session, email: str, now: datetime) -> UserRow:
    user = db.scalar(select(UserRow).where(UserRow.email == email))
    if user is None:
        # Open sign-up (owner decision 2).
        user = UserRow(id=f"user-{uuid.uuid4().hex}", email=email, created_at=now)
        db.add(user)
        db.flush()
    return user


def _start_session(db: Session, user: UserRow, now: datetime) -> NewSession:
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


class UnverifiedEmail(Exception):
    """The provider hasn't verified the address, so it can't name an account."""


def sign_in_with_identity(
    db: Session,
    *,
    provider: str,
    subject: str,
    email: str,
    email_verified: bool,
    name: str | None = None,
    picture: str | None = None,
) -> NewSession:
    """Sign in with another provider's identity (Google).

    A known identity signs in to its writer, whatever address the provider
    now reports. A new one joins the account with the same address, or
    starts one (open sign-up), but only when the provider says it verified
    that address: otherwise anyone could claim an account by typing its
    email into a provider that doesn't check."""
    now = _utcnow()
    identity = db.scalar(
        select(UserIdentityRow).where(
            UserIdentityRow.provider == provider, UserIdentityRow.subject == subject
        )
    )
    if identity is not None:
        user = db.get(UserRow, identity.user_id)
    else:
        user = None
    if user is None:
        if not email_verified:
            raise UnverifiedEmail()
        user = _user_for_email(db, normalize_email(email), now)
        if identity is None:
            identity = UserIdentityRow(
                id=f"identity-{uuid.uuid4().hex}",
                user_id=user.id,
                provider=provider,
                subject=subject,
                created_at=now,
            )
            db.add(identity)
        else:
            identity.user_id = user.id
    identity.last_sign_in_at = now
    _fill_profile(user, name, picture)
    return _start_session(db, user, now)


def _fill_profile(user: UserRow, name: str | None, picture: str | None) -> None:
    """A name the writer chose is theirs; the provider's only fills a blank.
    The photo follows the provider's current one."""
    if name and not user.display_name:
        user.display_name = name
    if picture:
        user.avatar_url = picture


class IdentityTaken(Exception):
    """That provider account already signs in to another writer."""


def link_identity(
    db: Session,
    user_id: str,
    *,
    provider: str,
    subject: str,
    name: str | None = None,
    picture: str | None = None,
) -> None:
    """Add a sign-in method to a signed-in writer (Account page). The writer
    is already proven, so the provider's address needn't match theirs."""
    now = _utcnow()
    identity = db.scalar(
        select(UserIdentityRow).where(
            UserIdentityRow.provider == provider, UserIdentityRow.subject == subject
        )
    )
    if identity is not None and identity.user_id != user_id:
        raise IdentityTaken()
    # One identity per provider per writer: linking another Google account
    # replaces the first.
    for old in db.scalars(
        select(UserIdentityRow).where(
            UserIdentityRow.user_id == user_id,
            UserIdentityRow.provider == provider,
            UserIdentityRow.subject != subject,
        )
    ):
        db.delete(old)
    if identity is None:
        db.add(
            UserIdentityRow(
                id=f"identity-{uuid.uuid4().hex}",
                user_id=user_id,
                provider=provider,
                subject=subject,
                created_at=now,
                last_sign_in_at=now,
            )
        )
    user = db.get(UserRow, user_id)
    if user is not None:
        _fill_profile(user, name, picture)
    db.commit()


def unlink_identity(db: Session, user_id: str, provider: str) -> None:
    """Email links always work for the account's address, so removing a
    provider never locks a writer out."""
    db.execute(
        delete(UserIdentityRow).where(
            UserIdentityRow.user_id == user_id, UserIdentityRow.provider == provider
        )
    )
    db.commit()


def has_identity(db: Session, user_id: str, provider: str) -> bool:
    return (
        db.scalar(
            select(UserIdentityRow.id).where(
                UserIdentityRow.user_id == user_id, UserIdentityRow.provider == provider
            )
        )
        is not None
    )


def session_count(db: Session, user_id: str) -> int:
    return db.scalar(
        select(func.count())
        .select_from(SessionRow)
        .where(SessionRow.user_id == user_id, SessionRow.expires_at > _utcnow())
    )


def end_all_sessions(db: Session, user_id: str) -> None:
    """Sign out everywhere, this browser included."""
    db.execute(delete(SessionRow).where(SessionRow.user_id == user_id))
    db.commit()


def set_display_name(db: Session, user_id: str, raw: str) -> None:
    user = db.get(UserRow, user_id)
    if user is None:
        return
    user.display_name = " ".join(raw.split())[:80] or None
    db.commit()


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
    "IdentityTaken",
    "end_all_sessions",
    "has_identity",
    "link_identity",
    "session_count",
    "set_display_name",
    "unlink_identity",
    "InvalidEmail",
    "LinkExpired",
    "NewSession",
    "SessionCheck",
    "SignedInUser",
    "Throttled",
    "UnverifiedEmail",
    "check_session",
    "create_login_link",
    "end_session",
    "hash_token",
    "normalize_email",
    "peek_link",
    "sign_in_with_identity",
    "verify_link",
]


def delete_account(db: Session, user_id: str) -> int:
    """Delete a writer and everything they own (T12.5), in one transaction:
    every project (as `purge_project` does), their import runs, API key,
    sign-in identities, sessions, sign-in links and the user row. Their
    running imports and maps are stopped first, so nothing new starts on
    their key; work already past its last model call finds the account gone
    and writes nothing (`snapshots.OwnerGone`). Returns how many projects
    were deleted."""
    from llm import writer_client
    from storage import snapshots
    from storage.models import ApiKeyRow

    writer_client.stop_writer(user_id)
    user = db.get(UserRow, user_id)
    if user is None:
        return 0
    email = user.email
    try:
        projects = snapshots.purge_owner_rows(db, user_id)
        db.execute(delete(ApiKeyRow).where(ApiKeyRow.user_id == user_id))
        db.execute(delete(UserIdentityRow).where(UserIdentityRow.user_id == user_id))
        db.execute(delete(SessionRow).where(SessionRow.user_id == user_id))
        db.execute(delete(LoginTokenRow).where(LoginTokenRow.user_email == email))
        db.execute(delete(UserRow).where(UserRow.id == user_id))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return projects
