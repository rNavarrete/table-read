"""Read-only without a key (sign-in design, T12.3; owner decision 1).

In hosted mode a writer without a working Anthropic key can list, open,
read and export projects, and delete them, but not change them. Many
ordinary edits run the model behind the scenes (a Plan edit's consistency
scan, a beat's fact extraction, Change Sets), so allowing edits without a
key would either skip those checks silently or refuse the edit and lose the
writer's text. The refusal is 409 `API_KEY_REQUIRED`, before anything is
read from the body.

Runs after the ownership gate on the same routers, so another writer's
project is still a plain 404.
"""

from __future__ import annotations

import re

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from auth import config, keys
from auth.deps import current_user
from auth.service import SignedInUser
from errors import ApiError
from storage.db import get_session

_UNSAFE = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_DELETE_PROJECT = re.compile(r"/api/v1/projects/[^/]+")

KEY_REQUIRED_MESSAGE = "Add your Anthropic API key in Settings to make changes."


def requires_key_to_change(
    request: Request,
    user: SignedInUser = Depends(current_user),
    session: Session = Depends(get_session),
) -> None:
    if not config.is_hosted() or request.method not in _UNSAFE:
        return
    if request.method == "DELETE" and _DELETE_PROJECT.fullmatch(request.url.path):
        return
    if not keys.has_working_key(session, user.id):
        raise ApiError(409, "API_KEY_REQUIRED", KEY_REQUIRED_MESSAGE)
