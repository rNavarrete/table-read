"""Sending the sign-in link (sign-in design, "Email").

Hosted mode posts to Resend's HTTPS API (owner decision 3) with `httpx`,
which the `anthropic` SDK already installs. Local mode, and hosted mode with
`TABLEREAD_DEV_AUTH=1` (the hosted e2e), keep the last link per address in
memory for `GET /auth/dev-last-link` instead.

The link carries a live sign-in token: it never goes into a log line, an
error message or an exception, here or in the caller.
"""

from __future__ import annotations

import logging
import os
import threading
from collections.abc import Callable

import httpx

from auth import config

_logger = logging.getLogger("auth.email")

RESEND_URL = "https://api.resend.com/emails"

_dev_links: dict[str, str] = {}
_dev_lock = threading.Lock()


class EmailUnavailable(Exception):
    """The sign-in email could not be sent. Carries no link or address."""


def dev_last_link(email: str) -> str | None:
    with _dev_lock:
        return _dev_links.get(email)


def _send_dev(email: str, link: str) -> None:
    with _dev_lock:
        _dev_links[email] = link


def _message(link: str) -> dict[str, str]:
    text = (
        "Here's your link to sign in to Table Read:\n\n"
        f"{link}\n\n"
        "It works once and expires in 15 minutes. If you didn't ask for it, "
        "you can ignore this email."
    )
    html = (
        "<p>Here's your link to sign in to Table Read:</p>"
        f'<p><a href="{link}">Sign in to Table Read</a></p>'
        "<p>It works once and expires in 15 minutes. If you didn't ask for "
        "it, you can ignore this email.</p>"
    )
    return {"subject": "Your Table Read sign-in link", "text": text, "html": html}


# Overridable in tests with an `httpx.MockTransport`; production uses the
# default transport.
transport_factory: Callable[[], httpx.BaseTransport | None] = lambda: None  # noqa: E731


def _send_resend(email: str, link: str) -> None:
    api_key = os.environ.get(config.RESEND_KEY_VAR, "")
    payload = {
        "from": os.environ.get(config.EMAIL_FROM_VAR) or config.DEFAULT_EMAIL_FROM,
        "to": [email],
        **_message(link),
    }
    try:
        with httpx.Client(transport=transport_factory(), timeout=10.0) as client:
            response = client.post(
                RESEND_URL,
                json=payload,
                headers={"Authorization": f"Bearer {api_key}"},
            )
    except httpx.HTTPError as exc:
        _logger.warning("sign-in email failed: %s", type(exc).__name__)
        raise EmailUnavailable() from None
    if response.status_code >= 300:
        _logger.warning("sign-in email failed: resend status %s", response.status_code)
        raise EmailUnavailable()


def send_sign_in_link(email: str, link: str) -> None:
    if config.dev_auth_enabled():
        _send_dev(email, link)
    else:
        _send_resend(email, link)
