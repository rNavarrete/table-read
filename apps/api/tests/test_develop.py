"""Develop workspace API (T13.1, data contract §1b / §4 Develop).

Pure HTTP + the snapshot helper: no LLM, no locks. Covers server-minted ids,
one snapshot per edit, validation, unknown ids/collections, card de-dupe, the
people routes, and that a pre-T13.1 doc (no `develop` key) still loads.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from develop import mint_id
from main import app
from storage.models import ProjectRow, SnapshotRow

client = TestClient(app)

PROJECT_ID = "proj-longpour"
BASE = f"/api/v1/projects/{PROJECT_ID}/develop"


def _snap_count(session) -> int:
    return session.query(SnapshotRow).filter_by(project_id=PROJECT_ID).count()


def test_project_without_develop_gets_empty_workspace(seeded_project, db_session):
    # A doc saved before T13.1 has no `develop` key at all.
    row = db_session.get(ProjectRow, PROJECT_ID)
    row.doc = {k: v for k, v in row.doc.items() if k != "develop"}
    db_session.commit()
    body = client.get(f"/api/v1/projects/{PROJECT_ID}").json()
    ws = body["develop"]
    assert ws["ideas"] == [] and ws["spark"]["logline"] == ""
    assert set(ws["spark"]) == {"logline", "theme", "comps"}
    assert isinstance(ws["ideas"], list)
    assert isinstance(ws["cards"], list)


def test_add_idea_mints_id_and_snapshots(seeded_project, db_session):
    before = _snap_count(db_session)
    res = client.post(
        f"{BASE}/ideas", json={"text": "Marta finds a second ledger.", "id": "client-id"}
    )
    assert res.status_code == 201
    ideas = res.json()["develop"]["ideas"]
    added = ideas[-1]
    assert added["text"] == "Marta finds a second ledger."
    assert added["id"].startswith("idea-") and added["id"] != "client-id"
    assert added["createdAt"].endswith("Z")
    db_session.expire_all()
    assert _snap_count(db_session) == before + 1


def test_mint_id_skips_past_highest_suffix():
    assert mint_id([{"id": "idea-2"}, {"id": "idea-9"}, {"id": "other"}], "idea") == "idea-10"
    assert mint_id([], "card") == "card-1"


def test_update_keeps_id_and_created_at(seeded_project, db_session):
    added = client.post(f"{BASE}/moments", json={"text": "Gap", "open": True}).json()["develop"][
        "moments"
    ][-1]
    res = client.patch(
        f"{BASE}/moments/{added['id']}",
        json={
            "text": "Reyes knocks at closing.",
            "open": False,
            "id": "x",
            "createdAt": "2000-01-01T00:00:00Z",
        },
    )
    assert res.status_code == 200
    row = next(m for m in res.json()["develop"]["moments"] if m["id"] == added["id"])
    assert row["text"] == "Reyes knocks at closing."
    assert row["open"] is False
    assert row["createdAt"] == added["createdAt"]


def test_delete_item_keeps_cards_text(seeded_project, db_session):
    idea = client.post(f"{BASE}/ideas", json={"text": "Ice machine cash."}).json()["develop"][
        "ideas"
    ][-1]
    card = client.post(
        f"{BASE}/cards",
        json={
            "kind": "Idea",
            "text": idea["text"],
            "sourceSection": "spark",
            "sourceId": idea["id"],
        },
    ).json()["develop"]["cards"][-1]
    body = client.delete(f"{BASE}/ideas/{idea['id']}").json()
    assert all(i["id"] != idea["id"] for i in body["develop"]["ideas"])
    assert any(
        c["id"] == card["id"] and c["text"] == "Ice machine cash." for c in body["develop"]["cards"]
    )


def test_same_source_card_is_not_duplicated(seeded_project, db_session):
    payload = {"kind": "Idea", "text": "One", "sourceSection": "spark", "sourceId": "idea-77"}
    first = client.post(f"{BASE}/cards", json=payload).json()["develop"]["cards"]
    second = client.post(f"{BASE}/cards", json=payload).json()["develop"]["cards"]
    assert len(second) == len(first)


def test_invalid_item_is_rejected_without_snapshot(seeded_project, db_session):
    before = _snap_count(db_session)
    res = client.post(f"{BASE}/palettes", json={"name": "Bad", "swatches": [{"hex": "red"}]})
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "VALIDATION"
    db_session.expire_all()
    assert _snap_count(db_session) == before


def test_unknown_collection_and_id_are_404(seeded_project, db_session):
    assert client.post(f"{BASE}/nope", json={"text": "x"}).status_code == 404
    res = client.patch(f"{BASE}/ideas/idea-999", json={"text": "x"})
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "NOT_FOUND"


def test_add_person_creates_character_and_profile(seeded_project, db_session):
    res = client.post(
        f"{BASE}/people", json={"name": "Sal Moretti", "profile": {"role": "Regular"}}
    )
    assert res.status_code == 201
    body = res.json()
    chars = {c["id"]: c for c in body["seriesBible"]["characters"]}
    assert chars["char-sal"]["name"] == "Sal Moretti"
    profile = next(p for p in body["develop"]["people"] if p["characterId"] == "char-sal")
    assert profile["role"] == "Regular"
    again = client.post(f"{BASE}/people", json={"name": "Sal"}).json()
    assert "char-sal-2" in {c["id"] for c in again["seriesBible"]["characters"]}


def test_profile_upsert_for_existing_character(seeded_project, db_session):
    res = client.patch(
        f"{BASE}/people/char-reyes", json={"wound": "Lost her partner on the marina."}
    )
    assert res.status_code == 200
    profile = next(p for p in res.json()["develop"]["people"] if p["characterId"] == "char-reyes")
    assert profile["wound"] == "Lost her partner on the marina."
    assert client.patch(f"{BASE}/people/char-nobody", json={"want": "x"}).status_code == 404


def test_stale_if_match_is_rejected(seeded_project, db_session):
    res = client.post(f"{BASE}/ideas", json={"text": "x"}, headers={"If-Match": "snap-stale"})
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "CONFLICT_STALE_HEAD"


def test_develop_edit_leaves_db_doc_valid(seeded_project, db_session):
    from schemas import Project

    client.post(f"{BASE}/videos", json={"text": "Lighting a bar", "url": "https://youtu.be/x"})
    db_session.expire_all()
    Project.model_validate(db_session.get(ProjectRow, PROJECT_ID).doc)


def test_singleton_merge_and_validation(seeded_project, db_session):
    res = client.patch(f"{BASE}/spark", json={"theme": "Truth costs family."})
    assert res.status_code == 200
    assert res.json()["develop"]["spark"]["theme"] == "Truth costs family."
    bad = client.patch(f"{BASE}/tone", json={"dials": [{"left": "a", "right": "b", "value": 400}]})
    assert bad.status_code == 400
    assert client.patch(f"{BASE}/ideas", json={"text": "x"}).status_code == 404
