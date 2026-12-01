"""The one ownership gate (sign-in design, T12.2 "Private projects").

Every route that takes a project id, or the id of something inside a
project (a ledger fact, a consistency flag, a Change Set), resolves through
one of the router-level dependencies below before the route runs. A project
that isn't yours answers exactly as a missing one does, 404 `NOT_FOUND`
with the same message, so its existence never leaks.

- **Local mode** treats every row as the one local writer's, so nothing is
  ever refused and new rows get no owner.
- **Hosted mode** requires `owner_user_id` to equal the signed-in writer's
  id. A row with no owner (one created locally) is nobody's until
  `python -m storage.assign_owner` claims it.

`tests/test_ownership.py` enumerates the app's routes and fails when a route
with a path parameter skips these gates.
"""

from __future__ import annotations

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from auth import config
from auth.deps import current_user
from auth.service import SignedInUser
from errors import ApiError
from storage.db import get_session
from storage.models import (
    ChangeSetRow,
    ConsistencyFlagRow,
    LedgerFactRow,
    ProjectRow,
)


def owner_id_for(user: SignedInUser) -> str | None:
    """What goes in `owner_user_id` on a new row: nothing in local mode."""
    return user.id if config.is_hosted() else None


def scoped_idempotency_key(user: SignedInUser, key: str) -> str:
    """Idempotency keys are unique per writer, not across the table: in
    hosted mode the stored key is prefixed with the writer's id, so another
    writer's key never matches yours (a replay of it is a fresh request).
    Local keys are stored as they always were. The prefix rides on the
    existing unique column, so no index changes."""
    owner = owner_id_for(user)
    return key if owner is None else f"{owner}:{key}"


def owns(user: SignedInUser, owner_user_id: str | None) -> bool:
    if not config.is_hosted():
        return True
    return owner_user_id is not None and owner_user_id == user.id


def _refuse_project(session: Session, user: SignedInUser, pid: str) -> None:
    if not config.is_hosted():
        return
    project = session.get(ProjectRow, pid)
    if project is not None and not owns(user, project.owner_user_id):
        # Word for word what the routes say for a project that doesn't exist.
        raise ApiError(404, "NOT_FOUND", f"project {pid!r} not found")


def owned_project(
    request: Request,
    user: SignedInUser = Depends(current_user),
    session: Session = Depends(get_session),
) -> None:
    """For `/projects/{pid}/…`. A missing project is left to the route,
    which already answers 404."""
    pid = request.path_params.get("pid")
    if pid is not None:
        _refuse_project(session, user, pid)


def _child_gate(model: type, param: str, label: str):
    def gate(
        request: Request,
        user: SignedInUser = Depends(current_user),
        session: Session = Depends(get_session),
    ) -> None:
        child_id = request.path_params.get(param)
        if child_id is None or not config.is_hosted():
            return
        row = session.get(model, child_id)
        if row is None:
            return
        project = session.get(ProjectRow, row.project_id)
        if project is None or not owns(user, project.owner_user_id):
            raise ApiError(404, "NOT_FOUND", f"{label} {child_id!r} not found")

    gate.__name__ = f"owned_{param}"
    return gate


owned_fact = _child_gate(LedgerFactRow, "fact_id", "fact")
owned_flag = _child_gate(ConsistencyFlagRow, "fid", "consistency flag")
owned_change_set = _child_gate(ChangeSetRow, "cid", "change set")

OWNERSHIP_GATES = (owned_project, owned_fact, owned_flag, owned_change_set)
