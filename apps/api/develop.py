"""Develop workspace mutations (T13.1, data contract §1b / §4).

Pure functions over a project doc dict: each returns a new doc and never
touches storage. Routes wrap them in `snapshots.mutate` (hard rule 4), so
every Develop edit is a snapshot like any other direct writer edit.

The server mints every id here (CLAUDE.md conventions: clients never mint
ids). Develop material has no locks and is not a structural plan field, so
these paths never call the lock filter or the consistency scan; nothing in
this module generates content.
"""

from __future__ import annotations

import copy
import re
from datetime import UTC, datetime

from schemas import (
    Character,
    DevelopCard,
    DevelopEntry,
    DevelopEntryCollection,
    DevelopPalette,
    DevelopPlace,
    DevelopProfile,
    DevelopWorkspace,
)

ID_PREFIX: dict[str, str] = {
    "ideas": "idea",
    "questions": "question",
    "timeline": "time",
    "groups": "group",
    "glossary": "term",
    "research": "research",
    "moodboard": "mood",
    "references": "ref",
    "shots": "shot",
    "videos": "video",
    "tracks": "track",
    "motifs": "motif",
    "moments": "moment",
    "lines": "line",
    "places": "place",
    "palettes": "palette",
    "cards": "card",
}

# Collections whose rows are full models other than DevelopEntry.
_MODEL_FOR: dict[str, type] = {
    "places": DevelopPlace,
    "palettes": DevelopPalette,
    "cards": DevelopCard,
}

COLLECTIONS: frozenset[str] = frozenset(
    [c.value for c in DevelopEntryCollection] + list(_MODEL_FOR)
)

# Fields a client may never set: the server owns them.
_SERVER_FIELDS = {"id", "createdAt"}


class DevelopError(ValueError):
    """Bad collection, unknown id, or an invalid item. Routes map to 400/404."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def workspace(doc: dict) -> dict:
    """The doc's Develop workspace, normalized with every default filled."""
    return DevelopWorkspace.model_validate(doc.get("develop") or {}).model_dump(
        by_alias=True, mode="json"
    )


def _with_workspace(doc: dict, ws: dict) -> dict:
    new_doc = copy.deepcopy(doc)
    new_doc["develop"] = ws
    return new_doc


def _check_collection(collection: str) -> None:
    if collection not in COLLECTIONS:
        raise DevelopError("NOT_FOUND", f"unknown Develop collection {collection!r}")


def mint_id(rows: list[dict], prefix: str) -> str:
    """`{prefix}-{n}` with n one past the highest numeric suffix in use."""
    pattern = re.compile(rf"^{re.escape(prefix)}-(\d+)$")
    highest = 0
    for row in rows:
        match = pattern.match(str(row.get("id", "")))
        if match:
            highest = max(highest, int(match.group(1)))
    return f"{prefix}-{highest + 1}"


def _validate_row(collection: str, row: dict) -> dict:
    model = _MODEL_FOR.get(collection, DevelopEntry)
    try:
        return model.model_validate(row).model_dump(by_alias=True, mode="json")
    except ValueError as exc:  # pydantic.ValidationError subclasses ValueError
        raise DevelopError("VALIDATION", f"invalid {collection} item") from exc


def _clean(fields: dict) -> dict:
    return {k: v for k, v in fields.items() if k not in _SERVER_FIELDS}


def add_item(doc: dict, collection: str, fields: dict) -> tuple[dict, str]:
    """Append a new row to `collection`; returns (new_doc, new_id)."""
    _check_collection(collection)
    ws = workspace(doc)
    rows = ws[collection]
    new_id = mint_id(rows, ID_PREFIX[collection])
    row = _validate_row(collection, {**_clean(fields), "id": new_id, "createdAt": _now()})
    if collection == "cards" and row.get("sourceId"):
        # One card per source: adding the same thing twice is a no-op.
        for existing in rows:
            if existing.get("sourceId") == row["sourceId"]:
                return doc, existing["id"]
    rows.append(row)
    return _with_workspace(doc, ws), new_id


def _find(rows: list[dict], item_id: str) -> int:
    for index, row in enumerate(rows):
        if row.get("id") == item_id:
            return index
    raise DevelopError("NOT_FOUND", f"no Develop item {item_id!r}")


def update_item(doc: dict, collection: str, item_id: str, fields: dict) -> dict:
    """Merge `fields` into one row (shallow), keeping its id and createdAt."""
    _check_collection(collection)
    ws = workspace(doc)
    rows = ws[collection]
    index = _find(rows, item_id)
    rows[index] = _validate_row(collection, {**rows[index], **_clean(fields)})
    return _with_workspace(doc, ws)


def delete_item(doc: dict, collection: str, item_id: str) -> dict:
    """Remove one row. Board cards pointing at it keep their frozen text."""
    _check_collection(collection)
    ws = workspace(doc)
    rows = ws[collection]
    del rows[_find(rows, item_id)]
    return _with_workspace(doc, ws)


def _slug(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "person"


def add_person(doc: dict, name: str, profile: dict) -> tuple[dict, str]:
    """Create a seriesBible character plus its Develop profile.

    The character id is `char-{first-name-slug}`, suffixed `-2`, `-3`… on a
    clash, matching the fixture's `char-marta` style.
    """
    name = name.strip()
    if not name:
        raise DevelopError("VALIDATION", "a person needs a name")
    new_doc = copy.deepcopy(doc)
    characters = new_doc["seriesBible"]["characters"]
    taken = {c["id"] for c in characters}
    base = f"char-{_slug(name.split()[0])}"
    cid, n = base, 1
    while cid in taken:
        n += 1
        cid = f"{base}-{n}"
    character = Character.model_validate(
        {
            "id": cid,
            "name": name,
            "embodiment": "",
            "presentation": "",
            "hiding": "",
            "traits": "",
            "seriesArc": "",
        }
    ).model_dump(by_alias=True, mode="json")
    characters.append(character)
    ws = workspace(new_doc)
    ws["people"].append(_validate_profile({**_clean(profile), "characterId": cid}))
    new_doc["develop"] = ws
    return new_doc, cid


def _validate_profile(row: dict) -> dict:
    try:
        return DevelopProfile.model_validate(row).model_dump(by_alias=True, mode="json")
    except ValueError as exc:
        raise DevelopError("VALIDATION", "invalid person profile") from exc


def upsert_profile(doc: dict, character_id: str, fields: dict) -> dict:
    """Merge `fields` into a character's Develop profile, creating it if the
    character (an existing seriesBible character) has none yet."""
    if not any(c["id"] == character_id for c in doc["seriesBible"]["characters"]):
        raise DevelopError("NOT_FOUND", f"no character {character_id!r}")
    ws = workspace(doc)
    fields = {k: v for k, v in fields.items() if k != "characterId"}
    for index, row in enumerate(ws["people"]):
        if row["characterId"] == character_id:
            ws["people"][index] = _validate_profile({**row, **fields})
            break
    else:
        ws["people"].append(_validate_profile({**fields, "characterId": character_id}))
    return _with_workspace(doc, ws)


SINGLETONS: frozenset[str] = frozenset({"spark", "setting", "tone"})


def update_singleton(doc: dict, name: str, fields: dict) -> dict:
    """Merge `fields` into `spark`, `setting` or `tone` (validated whole)."""
    if name not in SINGLETONS:
        raise DevelopError("NOT_FOUND", f"unknown Develop section {name!r}")
    ws = workspace(doc)
    ws[name] = {**ws[name], **fields}
    try:
        ws = DevelopWorkspace.model_validate(ws).model_dump(by_alias=True, mode="json")
    except ValueError as exc:
        raise DevelopError("VALIDATION", f"invalid {name}") from exc
    return _with_workspace(doc, ws)
