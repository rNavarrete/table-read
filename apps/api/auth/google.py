"""Continue with Google (accounts design, "Google sign-in").

Server-side OpenID Connect: authorization code with PKCE and a `state`
nonce. The start route keeps `state`, the PKCE verifier and where to go next
in a short-lived HttpOnly cookie scoped to these routes; the callback checks
`state`, swaps the code for tokens directly with Google, and reads the ID
token's claims. The ID token comes straight from Google's token endpoint over
TLS, so per OpenID Connect Core §3.1.3.7 its signature needn't be checked
(no JWT library); its issuer, audience and expiry still are.

Nothing here stores or logs a code, a token or an email address.

With `TABLEREAD_DEV_AUTH=1` and no Google client configured (the hosted
e2e), a fake Google on `/auth/google/dev-authorize` stands in: a one-field
form that hands back a code the callback accepts, PKCE checked the same way.
"""

from __future__ import annotations

import base64
import hashlib
import html
import json
import logging
import os
import secrets
import time
from collections.abc import Callable
from dataclasses import dataclass
from http.cookies import SimpleCookie
from urllib.parse import quote, urlencode

import httpx

from auth import config

_logger = logging.getLogger("auth.google")

CLIENT_ID_VAR = "GOOGLE_CLIENT_ID"
CLIENT_SECRET_VAR = "GOOGLE_CLIENT_SECRET"

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
_ISSUERS = frozenset({"accounts.google.com", "https://accounts.google.com"})

ROUTE_PREFIX = "/api/v1/auth/google"
FLOW_COOKIE = "tr_google"
FLOW_TTL_SECONDS = 600
PROVIDER = "google"

DEV_AUTHORIZE_PATH = f"{ROUTE_PREFIX}/dev-authorize"
_DEV_CLIENT_ID = "table-read-dev"
_DEV_CODE_PREFIX = "dev."

# Overridable in tests with an `httpx.MockTransport`.
transport_factory: Callable[[], httpx.BaseTransport | None] = lambda: None  # noqa: E731


class GoogleSignInFailed(Exception):
    """Anything that stops a Google sign-in. Carries no token or address;
    the writer sees one plain line."""


@dataclass(frozen=True)
class GoogleIdentity:
    subject: str
    email: str
    email_verified: bool
    name: str | None = None
    picture: str | None = None


@dataclass(frozen=True)
class Flow:
    state: str
    verifier: str
    next_path: str
    # True when a signed-in writer is linking Google from the Account page,
    # not signing in.
    link: bool = False


def _real_client() -> tuple[str, str] | None:
    client_id = os.environ.get(CLIENT_ID_VAR, "").strip()
    secret = os.environ.get(CLIENT_SECRET_VAR, "").strip()
    return (client_id, secret) if client_id and secret else None


def _dev_mode() -> bool:
    return _real_client() is None and config.dev_auth_enabled()


def is_dev() -> bool:
    """The fake Google is standing in for the real one."""
    return _dev_mode()


def enabled() -> bool:
    """Hosted mode with a Google client, or the hosted e2e's fake Google.
    Local mode has no sign-in at all."""
    if not config.is_hosted():
        return False
    return _real_client() is not None or _dev_mode()


def redirect_uri() -> str:
    return f"{config.app_origin()}{ROUTE_PREFIX}/callback"


def safe_next(raw: str | None) -> str:
    """A same-origin path to land on, never another site."""
    if (
        not raw
        or not raw.startswith("/")
        or raw.startswith("//")
        or "\\" in raw
        or raw.startswith("/signin")
        or raw.startswith("/api/")
    ):
        return "/projects"
    return raw


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def code_challenge(verifier: str) -> str:
    return _b64url(hashlib.sha256(verifier.encode("ascii")).digest())


# ── The flow cookie ─────────────────────────────────────────────────────


def new_flow(next_path: str | None, *, link: bool = False) -> Flow:
    return Flow(
        state=secrets.token_urlsafe(24),
        verifier=secrets.token_urlsafe(48),
        next_path=safe_next(next_path),
        link=link,
    )


def flow_cookie_header(flow: Flow | None) -> str:
    cookie: SimpleCookie = SimpleCookie()
    value = (
        ""
        if flow is None
        else ".".join(
            [
                flow.state,
                flow.verifier,
                _b64url(flow.next_path.encode("utf-8")),
                "link" if flow.link else "signin",
            ]
        )
    )
    cookie[FLOW_COOKIE] = value
    morsel = cookie[FLOW_COOKIE]
    morsel["path"] = ROUTE_PREFIX
    morsel["httponly"] = True
    # Lax: the cookie rides along when Google sends the writer back (a
    # top-level GET), and never on a cross-site POST.
    morsel["samesite"] = "Lax"
    morsel["max-age"] = FLOW_TTL_SECONDS if flow else 0
    if config.is_hosted():
        morsel["secure"] = True
    return morsel.OutputString()


def read_flow(raw: str | None) -> Flow | None:
    if not raw:
        return None
    parts = raw.split(".")
    if len(parts) != 4 or not all(parts) or parts[3] not in ("link", "signin"):
        return None
    try:
        next_path = _b64url_decode(parts[2]).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return None
    return Flow(
        state=parts[0],
        verifier=parts[1],
        next_path=safe_next(next_path),
        link=parts[3] == "link",
    )


# ── Talking to Google ───────────────────────────────────────────────────


def authorize_url(flow: Flow) -> str:
    params = {
        "response_type": "code",
        "redirect_uri": redirect_uri(),
        "scope": "openid email profile",
        "state": flow.state,
        "code_challenge": code_challenge(flow.verifier),
        "code_challenge_method": "S256",
        "prompt": "select_account",
    }
    real = _real_client()
    if real is None:
        params["client_id"] = _DEV_CLIENT_ID
        return f"{DEV_AUTHORIZE_PATH}?{urlencode(params)}"
    params["client_id"] = real[0]
    return f"{AUTHORIZE_URL}?{urlencode(params)}"


def _claims(id_token: str) -> dict:
    parts = id_token.split(".")
    if len(parts) != 3:
        raise GoogleSignInFailed()
    try:
        return json.loads(_b64url_decode(parts[1]))
    except ValueError:
        raise GoogleSignInFailed() from None


def _identity_from_claims(claims: dict, client_id: str) -> GoogleIdentity:
    audience = claims.get("aud")
    audiences = audience if isinstance(audience, list) else [audience]
    if (
        claims.get("iss") not in _ISSUERS
        or client_id not in audiences
        or not isinstance(claims.get("exp"), int | float)
        or claims["exp"] < time.time()
        or not isinstance(claims.get("sub"), str)
        or not claims["sub"]
        or not isinstance(claims.get("email"), str)
    ):
        raise GoogleSignInFailed()
    name = claims.get("name")
    picture = claims.get("picture")
    return GoogleIdentity(
        subject=claims["sub"],
        email=claims["email"],
        email_verified=claims.get("email_verified") is True,
        name=(name.strip()[:80] or None) if isinstance(name, str) else None,
        # Only an https photo, so the page never loads a mixed-content image.
        picture=picture
        if isinstance(picture, str) and picture.startswith("https://")
        else None,
    )


def exchange_code(code: str, flow: Flow) -> GoogleIdentity:
    """The writer's Google identity for a code from the callback."""
    real = _real_client()
    if real is None:
        if not _dev_mode():
            raise GoogleSignInFailed()
        return _dev_exchange(code, flow)
    client_id, secret = real
    try:
        with httpx.Client(transport=transport_factory(), timeout=10.0) as client:
            response = client.post(
                TOKEN_URL,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": redirect_uri(),
                    "client_id": client_id,
                    "client_secret": secret,
                    "code_verifier": flow.verifier,
                },
            )
    except httpx.HTTPError as exc:
        _logger.warning("google sign-in: token exchange failed: %s", type(exc).__name__)
        raise GoogleSignInFailed() from None
    if response.status_code != 200:
        _logger.warning("google sign-in: token endpoint status %s", response.status_code)
        raise GoogleSignInFailed()
    try:
        id_token = response.json()["id_token"]
    except (ValueError, KeyError, TypeError):
        raise GoogleSignInFailed() from None
    return _identity_from_claims(_claims(id_token), client_id)


# ── The hosted e2e's fake Google ────────────────────────────────────────


def dev_code(email: str, *, verified: bool, challenge: str) -> str:
    payload = {
        "sub": "dev-" + hashlib.sha256(email.lower().encode("utf-8")).hexdigest()[:16],
        "email": email,
        "email_verified": verified,
        "challenge": challenge,
    }
    return _DEV_CODE_PREFIX + _b64url(json.dumps(payload).encode("utf-8"))


def _dev_exchange(code: str, flow: Flow) -> GoogleIdentity:
    if not code.startswith(_DEV_CODE_PREFIX):
        raise GoogleSignInFailed()
    try:
        payload = json.loads(_b64url_decode(code[len(_DEV_CODE_PREFIX) :]))
    except ValueError:
        raise GoogleSignInFailed() from None
    if not secrets.compare_digest(
        str(payload.get("challenge", "")), code_challenge(flow.verifier)
    ):
        raise GoogleSignInFailed()
    claims = {
        "iss": "https://accounts.google.com",
        "aud": _DEV_CLIENT_ID,
        "exp": time.time() + 60,
        "sub": payload.get("sub"),
        "email": payload.get("email"),
        "email_verified": payload.get("email_verified"),
    }
    return _identity_from_claims(claims, _DEV_CLIENT_ID)


def dev_authorize_page(state: str, challenge: str) -> str:
    """A one-field stand-in for Google's account picker."""
    s = html.escape(state, quote=True)
    c = html.escape(challenge, quote=True)
    cancel = f"{ROUTE_PREFIX}/callback?error=access_denied&state={quote(state)}"
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Fake Google</title></head>
<body>
<h1>Fake Google (test only)</h1>
<form method="get" action="{DEV_AUTHORIZE_PATH}">
<input type="hidden" name="state" value="{s}">
<input type="hidden" name="code_challenge" value="{c}">
<label>Email <input name="email" type="email" required></label>
<label><input name="verified" type="checkbox" value="1" checked> Verified</label>
<button type="submit">Continue</button>
</form>
<a href="{html.escape(cancel, quote=True)}">Cancel</a>
</body></html>"""
