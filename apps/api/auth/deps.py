"""`current_user`: the writer a request acts for (sign-in design, T12.1).

Local mode has one implicit writer, `LOCAL_USER`. Hosted mode reads the
writer `auth.gate.HostedGate` found from the session cookie. T12.2's
ownership gate builds on this.
"""

from __future__ import annotations

from fastapi import Request

from auth import config
from auth.service import SignedInUser
from errors import ApiError

LOCAL_USER = SignedInUser(id="local", email=None)


def current_user(request: Request) -> SignedInUser:
    if not config.is_hosted():
        return LOCAL_USER
    user = getattr(request.state, "user", None)
    if user is None:
        raise ApiError(401, "UNAUTHENTICATED", "Sign in to continue.")
    return user
