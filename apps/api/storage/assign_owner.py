"""Claim a local database's projects for one account (sign-in design, T12.2).

    python -m storage.assign_owner --email you@example.com

Assigns every project and import run with no owner, which is every row a
local Table Read created, to the account with that email, creating the
account if it doesn't exist yet (signing in with that email then reaches
it). Rows that already have an owner are left alone, so running it twice
changes nothing. Run it once when moving a local database to hosting.
"""

from __future__ import annotations

import argparse
import sys
import uuid

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from auth.service import InvalidEmail, normalize_email
from storage.db import Base, SessionLocal, engine, ensure_storage_schema
from storage.models import ImportRunRow, ProjectRow, UserRow, _utcnow


def assign_owner(session: Session, email: str) -> tuple[str, int, int]:
    """Returns `(user_id, projects_claimed, import_runs_claimed)`."""
    email = normalize_email(email)
    user = session.scalar(select(UserRow).where(UserRow.email == email))
    if user is None:
        user = UserRow(id=f"user-{uuid.uuid4().hex}", email=email, created_at=_utcnow())
        session.add(user)
        session.flush()
    projects = session.execute(
        update(ProjectRow)
        .where(ProjectRow.owner_user_id.is_(None))
        .values(owner_user_id=user.id)
    ).rowcount
    runs = session.execute(
        update(ImportRunRow)
        .where(ImportRunRow.owner_user_id.is_(None))
        .values(owner_user_id=user.id)
    ).rowcount
    session.commit()
    return user.id, projects, runs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--email", required=True, help="the account to own them")
    args = parser.parse_args(argv)
    Base.metadata.create_all(bind=engine)
    ensure_storage_schema()
    with SessionLocal() as session:
        try:
            _, projects, runs = assign_owner(session, args.email)
        except InvalidEmail:
            print("That isn't an email address.", file=sys.stderr)
            return 2
    print(f"Assigned {projects} project(s) and {runs} import run(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
