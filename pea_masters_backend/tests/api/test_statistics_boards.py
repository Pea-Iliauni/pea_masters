"""Statistics boards (app/statistics_boards.py): saved setups that belong to their owner, can be shared read-only
with the organization's other Admins and Coordinators, are checked before they're kept, and are audited."""

from sqlalchemy import select

from app.models import AuditLog
from tests.api.test_sent_evaluations import team  # noqa: F401 (a fixture)

ITEMS = [
    {"type": "section", "section": "figures", "note": "  Most forms are in.  "},
    {"type": "analysis", "kind": "bivariate", "x": "department", "y": "score", "plot": "box", "note": ""},
    {"type": "section", "section": "parts"},
]


def board(name="Department review", shared=False, **definition):
    return {"name": name, "shared": shared,
            "definition": {"include": "approved", "level": "department", "items": ITEMS, **definition}}


def audited(db, action):
    return db.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id)).all()


def test_a_coordinator_saves_changes_and_deletes_their_board(base, team, db):  # noqa: F811
    head, url = team["head"], f"{base}/statistics/boards"
    made = head.post(url, json=board(name="  Department   review ")).json()
    assert made["name"] == "Department review" and made["mine"] and made["owner_name"] == "Head Person"
    assert [i.get("section") or i["x"] for i in made["definition"]["items"]] == ["figures", "department", "parts"]
    assert made["definition"]["items"][0]["note"] == "Most forms are in."

    reordered = board(name="Department review", shared=True)
    reordered["definition"]["items"] = list(reversed(ITEMS))
    changed = head.put(f"{url}/{made['id']}", json=reordered).json()
    assert changed["shared"] and changed["definition"]["items"][0]["section"] == "parts"
    assert [b["id"] for b in head.get(url).json()] == [made["id"]]

    assert head.delete(f"{url}/{made['id']}").status_code == 204
    assert head.get(url).json() == [] and head.get(f"{url}/{made['id']}").status_code == 404

    created, updated, deleted = (audited(db, f"statistics_board.{a}")[-1] for a in ("created", "updated", "deleted"))
    assert created.after == {"name": "Department review", "shared": False, "items": 3}
    assert (updated.before["shared"], updated.after["shared"]) == (False, True)
    assert deleted.before["name"] == "Department review" and deleted.acting_role == "coordinator"


def test_shared_boards_open_for_others_but_only_the_owner_changes_them(as_admin, base, team):  # noqa: F811
    head, url = team["head"], f"{base}/statistics/boards"
    private = head.post(url, json=board(name="Mine only")).json()
    shared = head.post(url, json=board(name="For everyone", shared=True)).json()

    seen = as_admin.get(url).json()
    assert [(b["name"], b["mine"]) for b in seen] == [("For everyone", False)]
    assert as_admin.get(f"{url}/{private['id']}").status_code == 404  # not even that it exists
    assert as_admin.get(f"{url}/{shared['id']}").json()["owner_name"] == "Head Person"

    refused = as_admin.put(f"{url}/{shared['id']}", json=board(name="Taken over"))
    assert refused.status_code == 403 and refused.json()["detail"]["code"] == "not_owner"
    assert as_admin.delete(f"{url}/{shared['id']}").status_code == 403
    assert as_admin.put(f"{url}/{private['id']}", json=board()).status_code == 404

    # A copy is the admin's own
    copy = as_admin.post(url, json={**board(name="My copy"), "definition": shared["definition"]}).json()
    assert copy["mine"] and not copy["shared"]
    assert {b["name"] for b in head.get(url).json()} == {"Mine only", "For everyone"}


def test_researchers_have_no_boards(base, team):  # noqa: F811
    url, nino = f"{base}/statistics/boards", team["nino"]
    made = team["head"].post(url, json=board(shared=True)).json()
    assert nino.get(url).status_code == 403
    assert nino.get(f"{url}/{made['id']}").status_code == 403
    assert nino.post(url, json=board()).status_code == 403


def test_a_board_is_checked_before_it_is_kept(base, team):  # noqa: F811
    head, url = team["head"], f"{base}/statistics/boards"
    bad = [
        {"name": "   "},
        {"definition": {"items": [{"type": "section", "section": "salaries"}]}},
        {"definition": {"items": [{"type": "analysis", "kind": "bivariate", "x": "score"}]}},
        {"definition": {"items": [{"type": "analysis", "kind": "univariate", "x": "score", "plot": "pie3d"}]}},
        {"definition": {"items": [{"type": "section", "section": "figures", "note": "x" * 2001}]}},
        {"definition": {"items": [{"type": "section", "section": "figures"}] * 41}},
        {"definition": {"level": "galaxy"}},
        {"definition": {"items": [], "figures": [1, 2, 3]}},  # figures are never stored
    ]
    for change in bad:
        body = board()
        body["definition"] = {**body["definition"], **change.get("definition", {})}
        body["name"] = change.get("name", body["name"])
        assert head.post(url, json=body).status_code == 422, change
    assert head.get(url).json() == []
