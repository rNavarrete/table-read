"""Serving the built web app in hosted mode (sign-in design, "One origin").

In hosted mode the API serves `apps/web/dist` from its own origin, so the
session cookie, the Origin check and every relative `/api/v1` call work with
no cross-site setup. A signed-out page load (anything but `/signin` and the
built files) is sent to `/signin?next=…`.

Local mode is unchanged: Vite serves the app and this route answers 404, as
an unknown path did before.
"""

from __future__ import annotations

from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse, Response
from starlette.concurrency import run_in_threadpool

from auth import config
from auth.gate import _check, session_cookie_header

web_router = APIRouter()

_SIGNED_OUT_PAGES = frozenset({"signin", "signin/confirm"})


def _built_file(dist: Path, path: str) -> Path | None:
    if not path:
        return None
    candidate = (dist / path).resolve()
    if not candidate.is_relative_to(dist.resolve()) or not candidate.is_file():
        return None
    return candidate


@web_router.get("/{path:path}", include_in_schema=False)
async def serve_web_app(path: str, request: Request) -> Response:
    if not config.is_hosted() or path.startswith("api/"):
        raise HTTPException(status_code=404)
    dist = config.web_dist_dir()
    index = dist / "index.html"
    if not index.is_file():
        raise HTTPException(status_code=404)

    built = _built_file(dist, path)
    if built is not None:
        return FileResponse(built)

    page = path.rstrip("/")
    if page not in _SIGNED_OUT_PAGES:
        token = request.cookies.get(config.SESSION_COOKIE)
        if await run_in_threadpool(_check, token) is None:
            target = "/" + path
            if request.url.query:
                target += "?" + request.url.query
            response: Response = RedirectResponse(
                f"/signin?next={quote(target, safe='')}", status_code=303
            )
            if token:
                response.headers.append("set-cookie", session_cookie_header(None))
            return response

    return FileResponse(index, headers={"Cache-Control": "no-cache"})
