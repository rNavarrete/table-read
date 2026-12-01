"""`TABLEREAD_MODE` and the hosted-mode settings (sign-in design, "Two modes").

Read from the environment on every call, not cached at import: tests switch
modes with `monkeypatch.setenv`, and local mode (the default) must behave
exactly as before this milestone.
"""

from __future__ import annotations

import logging
import os
from datetime import timedelta
from pathlib import Path

from schemas import AppMode

_logger = logging.getLogger("auth.config")

MODE_VAR = "TABLEREAD_MODE"
ORIGIN_VAR = "TABLEREAD_APP_ORIGIN"
DEV_AUTH_VAR = "TABLEREAD_DEV_AUTH"
RESEND_KEY_VAR = "RESEND_API_KEY"
EMAIL_FROM_VAR = "TABLEREAD_EMAIL_FROM"
WEB_DIST_VAR = "TABLEREAD_WEB_DIST"

DEFAULT_EMAIL_FROM = "Table Read <sign-in@hellotableread.com>"
DEFAULT_LOCAL_ORIGIN = "http://localhost:5173"
DEFAULT_WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"

SESSION_COOKIE = "tr_session"
LINK_TTL = timedelta(minutes=15)
SESSION_TTL = timedelta(days=30)
# A session's expiry slides forward on use, at most once per this interval,
# so an active writer isn't writing to the database on every request.
SESSION_SLIDE_INTERVAL = timedelta(hours=1)
LINKS_PER_EMAIL_PER_HOUR = 5
LINKS_PER_IP_PER_HOUR = 20


def app_mode() -> AppMode:
    raw = os.environ.get(MODE_VAR, "").strip().lower()
    if raw in ("", "local"):
        return AppMode.local
    if raw == "hosted":
        return AppMode.hosted
    # An unknown value must not quietly fall back to local (no sign-in).
    raise RuntimeError(f"{MODE_VAR} must be 'local' or 'hosted'")


def is_hosted() -> bool:
    return app_mode() == AppMode.hosted


def dev_auth_enabled() -> bool:
    """Sign-in links go to `GET /auth/dev-last-link` instead of email.

    Always on in local mode; in hosted mode only with `TABLEREAD_DEV_AUTH=1`,
    which only the hosted e2e sets."""
    return not is_hosted() or os.environ.get(DEV_AUTH_VAR) == "1"


def app_origin() -> str:
    """Where the web app is served; links point here and writes must come
    from here. Required in hosted mode (`check_hosted_config`)."""
    origin = os.environ.get(ORIGIN_VAR, "").strip().rstrip("/")
    return origin or DEFAULT_LOCAL_ORIGIN


def web_dist_dir() -> Path:
    return Path(os.environ.get(WEB_DIST_VAR) or DEFAULT_WEB_DIST)


def check_hosted_config() -> None:
    """Refuse to start a hosted server that would be unsafe or unusable.

    Runs at startup. Local mode needs nothing new.
    """
    if not is_hosted():
        return
    missing = []
    if not os.environ.get(ORIGIN_VAR, "").strip():
        missing.append(ORIGIN_VAR)
    if not dev_auth_enabled() and not os.environ.get(RESEND_KEY_VAR):
        missing.append(RESEND_KEY_VAR)
    # T12.3: writers' keys are encrypted under this; no plain-text fallback.
    from auth.keys import ENCRYPTION_KEY_VAR, MasterKeyMissing, master_key

    try:
        master_key()
    except MasterKeyMissing:
        missing.append(f"{ENCRYPTION_KEY_VAR} (32 bytes, base64 or hex)")
    # Google sign-in is optional, but half a client is a mistake.
    google_vars = ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")
    google_set = [name for name in google_vars if os.environ.get(name, "").strip()]
    if len(google_set) == 1:
        missing.append(next(name for name in google_vars if name not in google_set))
    if missing:
        raise RuntimeError(
            "TABLEREAD_MODE=hosted needs " + ", ".join(missing) + " to be set"
        )
    if os.environ.get(DEV_AUTH_VAR) == "1":
        _logger.warning(
            "%s=1: sign-in links are served by /api/v1/auth/dev-last-link "
            "instead of email. For the hosted e2e only, never production.",
            DEV_AUTH_VAR,
        )
