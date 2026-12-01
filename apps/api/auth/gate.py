"""The hosted-mode gate in front of `/api` (sign-in design, T12.1).

A plain ASGI middleware rather than `BaseHTTPMiddleware`, so the import and
Narrative Map event streams pass through untouched. In local mode it does
nothing at all.

In hosted mode, for every `/api/...` request:

1. **Origin check.** POST, PUT, PATCH and DELETE must carry an `Origin`
   header equal to `TABLEREAD_APP_ORIGIN`, or get 403 `FORBIDDEN_ORIGIN`.
   With the `SameSite=Lax` session cookie this is the CSRF defence: no token
   plumbing, so the web app's direct `fetch` calls stay as they are.
2. **Session.** Everything except health and the sign-in routes needs a
   live `tr_session` cookie, or gets 401 `UNAUTHENTICATED`. The signed-in
   writer is left in `request.state.user` for `auth.deps.current_user`.

Pages and static files are not gated here: `auth.web` serves them and sends
a signed-out page load to `/signin`.
"""

from __future__ import annotations

from http.cookies import SimpleCookie

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from auth import config
from auth.service import SessionCheck, check_session
from storage.db import SessionLocal

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})

PUBLIC_API_PATHS = frozenset(
    {
        "/api/v1/health",
        "/api/v1/auth/link",
        "/api/v1/auth/peek",
        "/api/v1/auth/verify",
        "/api/v1/auth/signout",
        "/api/v1/auth/dev-last-link",
        "/api/v1/auth/methods",
        "/api/v1/auth/google/start",
        "/api/v1/auth/google/callback",
        "/api/v1/auth/google/dev-authorize",
    }
)


def session_cookie_header(token: str | None) -> str:
    """`Set-Cookie` for the session: HttpOnly, SameSite=Lax, Path=/, Secure
    in hosted mode. `None` clears it."""
    cookie: SimpleCookie = SimpleCookie()
    cookie[config.SESSION_COOKIE] = token or ""
    morsel = cookie[config.SESSION_COOKIE]
    morsel["path"] = "/"
    morsel["httponly"] = True
    morsel["samesite"] = "Lax"
    morsel["max-age"] = int(config.SESSION_TTL.total_seconds()) if token else 0
    if config.is_hosted():
        morsel["secure"] = True
    return morsel.OutputString()


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status, content={"error": {"code": code, "message": message}}
    )


def _check(token: str | None) -> SessionCheck | None:
    db = SessionLocal()
    try:
        return check_session(db, token)
    finally:
        db.close()


class HostedGate:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or not config.is_hosted()
            or not scope["path"].startswith("/api/")
        ):
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        if (
            scope["method"] in UNSAFE_METHODS
            and request.headers.get("origin") != config.app_origin()
        ):
            await _error(403, "FORBIDDEN_ORIGIN", "request refused: wrong origin")(
                scope, receive, send
            )
            return
        if scope["path"] in PUBLIC_API_PATHS:
            await self.app(scope, receive, send)
            return

        token = request.cookies.get(config.SESSION_COOKIE)
        check = await run_in_threadpool(_check, token)
        if check is None:
            response = _error(401, "UNAUTHENTICATED", "Sign in to continue.")
            if token:
                response.headers.append("set-cookie", session_cookie_header(None))
            await response(scope, receive, send)
            return

        scope.setdefault("state", {})["user"] = check.user
        if not check.refreshed:
            await self.app(scope, receive, send)
            return

        # The server-side expiry just slid forward; move the cookie's too.
        refreshed_cookie = session_cookie_header(token).encode("latin-1")

        async def send_with_cookie(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                headers.append((b"set-cookie", refreshed_cookie))
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_cookie)
