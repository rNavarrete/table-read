"""SQLAlchemy ORM models — the six project-scoped tables (data contract §3).

Columns generally mirror the matching contract type (`schemas.py`)
field-for-field; nested structures (`sourceSpan`, `knownBy`, embeddings, and
the fully materialized snapshot `doc`/`ledger`/`flags`) are stored as JSON
blobs rather than decomposed further, matching §3's "materialized, not
deltas" snapshot semantics. `project_id` columns are storage-only plumbing
(not part of any wire schema) needed to scope rows to a project; §3 lists
one explicitly for `snapshots`, `change_sets`, and `suggestion_history`, and
this module adds the same for `ledger_facts` and `consistency_flags` since
those tables need it too and the wire shape (scoped by URL) doesn't carry it.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import JSON, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from storage.db import Base


def _utcnow() -> datetime:
    """Naive UTC — the repo-wide DB timestamp convention (controller ruling, T1.1).

    SQLite round-trips datetimes as naive, so storing tz-aware values creates a
    mixed world where fresh in-memory and DB-read timestamps can't be compared
    (TypeError). All DB timestamps are naive UTC; shared by these column
    defaults and the snapshot write-path (storage/snapshots.py).
    """
    return datetime.now(UTC).replace(tzinfo=None)


class ProjectRow(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(primary_key=True)
    doc: Mapped[dict] = mapped_column(JSON)
    head_snapshot_id: Mapped[str | None] = mapped_column(default=None)
    creation_idempotency_key: Mapped[str | None] = mapped_column(
        unique=True, default=None
    )
    creation_request_hash: Mapped[str | None] = mapped_column(default=None)
    # T12.2: the writer (`users.id`) who owns it. Always NULL in local mode,
    # where one implicit writer owns everything; required in hosted mode.
    owner_user_id: Mapped[str | None] = mapped_column(index=True, default=None)
    # §3 "timestamps": server-managed, set on insert. T1.1's mutation
    # transaction is expected to bump updated_at on each mutation; T0.3 only
    # needs the columns populated at seed/create time.
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=_utcnow)


class NarrativeMapRunRow(Base):
    """Durable, resumable work record for one source-versioned map analysis.

    The raw script remains in `SnapshotRow.doc`; `checkpoint` stores only
    completed derived packets so a retry can continue from the last verified
    stage without paying to re-analyze the entire episode.
    """

    __tablename__ = "narrative_map_runs"

    id: Mapped[str] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    run_key: Mapped[str] = mapped_column(unique=True, index=True)
    source_snapshot_id: Mapped[str] = mapped_column(index=True)
    source_hash: Mapped[str] = mapped_column(index=True)
    analysis_version: Mapped[str]
    status: Mapped[str] = mapped_column(index=True)
    phase: Mapped[str]
    scene_count: Mapped[int] = mapped_column(default=0)
    completed_scene_count: Mapped[int] = mapped_column(default=0)
    attempt_count: Mapped[int] = mapped_column(default=0)
    estimated_cost_usd: Mapped[float | None] = mapped_column(default=None)
    actual_input_tokens: Mapped[int | None] = mapped_column(default=None)
    actual_output_tokens: Mapped[int | None] = mapped_column(default=None)
    result_snapshot_id: Mapped[str | None] = mapped_column(default=None)
    error_code: Mapped[str | None] = mapped_column(default=None)
    error_message: Mapped[str | None] = mapped_column(default=None)
    checkpoint: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=_utcnow)


class ImportRunRow(Base):
    """Pre-project durable state for an atomic create-and-import attempt.

    The project still appears only after every analysis stage succeeds.
    Completed analysis units live in ``ImportRunUnitRow`` so provider errors
    and browser refreshes do not force already-paid work to run again.
    """

    __tablename__ = "import_runs"

    id: Mapped[str] = mapped_column(primary_key=True)
    # In hosted mode prefixed with the owner's id (auth.ownership.
    # scoped_idempotency_key), so keys are unique per writer.
    idempotency_key: Mapped[str] = mapped_column(unique=True, index=True)
    # T12.2: as `ProjectRow.owner_user_id`.
    owner_user_id: Mapped[str | None] = mapped_column(index=True, default=None)
    request_hash: Mapped[str] = mapped_column(index=True)
    source_hash: Mapped[str] = mapped_column(index=True)
    analysis_version: Mapped[str]
    status: Mapped[str] = mapped_column(index=True)
    phase: Mapped[str]
    scene_count: Mapped[int] = mapped_column(default=0)
    completed_scene_count: Mapped[int] = mapped_column(default=0)
    attempt_count: Mapped[int] = mapped_column(default=0)
    result_project_id: Mapped[str | None] = mapped_column(default=None)
    error_code: Mapped[str | None] = mapped_column(default=None)
    error_message: Mapped[str | None] = mapped_column(default=None)
    checkpoint: Mapped[dict] = mapped_column(JSON, default=dict)
    # T11.1: what the run has spent (`llm.costs.CostMeter.snapshot()`): kept
    # across resumes; once completed, the import's receipt.
    cost: Mapped[dict | None] = mapped_column(JSON, default=None)
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=_utcnow)


class ImportRunUnitRow(Base):
    """One independently reusable import result, keyed by stage and index."""

    __tablename__ = "import_run_units"

    id: Mapped[str] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(ForeignKey("import_runs.id"), index=True)
    stage: Mapped[str] = mapped_column(index=True)
    unit_index: Mapped[int]
    payload: Mapped[dict | list] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=_utcnow)


class SnapshotRow(Base):
    __tablename__ = "snapshots"

    id: Mapped[str] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    parent_id: Mapped[str | None] = mapped_column(default=None)
    instruction: Mapped[str]
    doc: Mapped[dict] = mapped_column(JSON)
    ledger: Mapped[list] = mapped_column(JSON)
    flags: Mapped[list] = mapped_column(JSON)
    ts: Mapped[str]


class LedgerFactRow(Base):
    __tablename__ = "ledger_facts"

    id: Mapped[str] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    fact: Mapped[str]
    fact_type: Mapped[str]
    source_span: Mapped[dict] = mapped_column(JSON)
    source_text: Mapped[str]
    known_by: Mapped[list] = mapped_column(JSON)
    # T7.23 knowledge-transition history beyond the baseline known_by set.
    knowledge_events: Mapped[list] = mapped_column(JSON, default=list)
    audience_knows: Mapped[bool]
    # T10.8 exposition audit; null on facts that predate it.
    delivery: Mapped[str | None] = mapped_column(default=None)
    needed_by_scene_id: Mapped[str | None] = mapped_column(default=None)
    provenance: Mapped[str]
    confidence: Mapped[float]
    status: Mapped[str] = mapped_column(index=True)
    supersedes: Mapped[str | None] = mapped_column(default=None)
    superseded_by: Mapped[str | None] = mapped_column(default=None)

    def to_wire_dict(self) -> dict:
        """camelCase dict matching the `LedgerFact` contract shape (schemas.py)."""
        return {
            "id": self.id,
            "fact": self.fact,
            "factType": self.fact_type,
            "sourceSpan": self.source_span,
            "sourceText": self.source_text,
            "knownBy": self.known_by,
            "knowledgeEvents": self.knowledge_events,
            "audienceKnows": self.audience_knows,
            "delivery": self.delivery,
            "neededBySceneId": self.needed_by_scene_id,
            "provenance": self.provenance,
            "confidence": self.confidence,
            "status": self.status,
            "supersedes": self.supersedes,
            "supersededBy": self.superseded_by,
        }

    @classmethod
    def from_wire_dict(cls, project_id: str, data: dict) -> LedgerFactRow:
        """Rebuild a row from a `LedgerFact` wire dict (inverse of to_wire_dict)."""
        return cls(
            id=data["id"],
            project_id=project_id,
            fact=data["fact"],
            fact_type=data["factType"],
            source_span=data["sourceSpan"],
            source_text=data["sourceText"],
            known_by=data["knownBy"],
            # T7.23: default [] for wire dicts predating this field.
            knowledge_events=data.get("knowledgeEvents", []),
            audience_knows=data["audienceKnows"],
            # T10.8: absent from wire dicts that predate the exposition audit.
            delivery=data.get("delivery"),
            needed_by_scene_id=data.get("neededBySceneId"),
            provenance=data["provenance"],
            confidence=data["confidence"],
            status=data["status"],
            supersedes=data["supersedes"],
            superseded_by=data["supersededBy"],
        )


class ChangeSetRow(Base):
    __tablename__ = "change_sets"

    id: Mapped[str] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    doc: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(index=True)


class ConsistencyFlagRow(Base):
    __tablename__ = "consistency_flags"

    id: Mapped[str] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    object_type: Mapped[str]
    object_id: Mapped[str]
    fact_id: Mapped[str | None] = mapped_column(default=None)
    explanation: Mapped[str]
    severity: Mapped[str]
    status: Mapped[str] = mapped_column(index=True)
    source_change: Mapped[str]

    def to_wire_dict(self) -> dict:
        """camelCase dict matching the `ConsistencyFlag` contract shape (schemas.py)."""
        return {
            "id": self.id,
            "objectType": self.object_type,
            "objectId": self.object_id,
            "factId": self.fact_id,
            "explanation": self.explanation,
            "severity": self.severity,
            "status": self.status,
            "sourceChange": self.source_change,
        }

    @classmethod
    def from_wire_dict(cls, project_id: str, data: dict) -> ConsistencyFlagRow:
        """Rebuild a row from a `ConsistencyFlag` wire dict (inverse of to_wire_dict)."""
        return cls(
            id=data["id"],
            project_id=project_id,
            object_type=data["objectType"],
            object_id=data["objectId"],
            fact_id=data["factId"],
            explanation=data["explanation"],
            severity=data["severity"],
            status=data["status"],
            source_change=data["sourceChange"],
        )


class SuggestionHistoryRow(Base):
    __tablename__ = "suggestion_history"

    id: Mapped[str] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    text: Mapped[str]
    embedding: Mapped[list | None] = mapped_column(JSON, default=None)


# ── Accounts (T12.1). Storage-only: none of these rows is a wire type. ──


class UserRow(Base):
    """One writer. Only exists in hosted mode; local mode has one implicit
    writer and no row."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(primary_key=True)
    # Lowercased and stripped before it gets here (auth/service.py).
    email: Mapped[str] = mapped_column(unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    last_sign_in_at: Mapped[datetime | None] = mapped_column(default=None)
    # The Account page's profile: a name the writer chose (first filled from
    # Google) and Google's photo, if they signed in with Google.
    display_name: Mapped[str | None] = mapped_column(default=None)
    avatar_url: Mapped[str | None] = mapped_column(default=None)


class LoginTokenRow(Base):
    """One emailed sign-in link. Only the token's SHA-256 is stored, so a
    copy of the database can't sign anyone in. `requester_ip` exists only to
    count link requests per address for throttling."""

    __tablename__ = "login_tokens"

    token_hash: Mapped[str] = mapped_column(primary_key=True)
    user_email: Mapped[str] = mapped_column(index=True)
    requester_ip: Mapped[str | None] = mapped_column(index=True, default=None)
    created_at: Mapped[datetime] = mapped_column(default=_utcnow, index=True)
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None] = mapped_column(default=None)


class SessionRow(Base):
    """A signed-in browser. The cookie holds the token; only its SHA-256 is
    stored here."""

    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    expires_at: Mapped[datetime]
    last_seen_at: Mapped[datetime] = mapped_column(default=_utcnow)


class UserIdentityRow(Base):
    """A sign-in identity from another provider (Google), tied to one writer.

    The provider's stable id (`subject`, Google's `sub`) decides the account,
    not the email, so a writer who changes their Gmail address keeps theirs.
    No provider token is stored."""

    __tablename__ = "user_identities"
    __table_args__ = (UniqueConstraint("provider", "subject"),)

    id: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    provider: Mapped[str]
    subject: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    last_sign_in_at: Mapped[datetime | None] = mapped_column(default=None)


class ApiKeyRow(Base):
    """A writer's own Anthropic API key (T12.3), encrypted with AES-GCM under
    `TABLEREAD_KEY_ENCRYPTION_KEY` (auth/keys.py). The plain key is never
    stored; `key_hint` is its last 4 characters, the only part that ever
    leaves the server."""

    __tablename__ = "api_keys"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    # version byte + 12-byte nonce + AES-GCM ciphertext and tag.
    ciphertext: Mapped[bytes]
    key_hint: Mapped[str]
    # "ok" | "invalid" | "out_of_credits" (T12.4 updates it on use).
    status: Mapped[str] = mapped_column(default="ok")
    created_at: Mapped[datetime] = mapped_column(default=_utcnow)
    # None when Anthropic couldn't be reached to check it.
    last_validated_at: Mapped[datetime | None] = mapped_column(default=None)
