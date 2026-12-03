"""Reports (app/statistics_reports.py): the owner's draft, what others see once it's published, what's refused, and that
every change is audited."""

import copy

import pytest
from sqlalchemy import select

from app.models import AuditLog
from tests.api.test_evaluation_reviews import submitted_form
from tests.api.test_sent_evaluations import team  # noqa: F401 (a fixture)

VISUAL = {"id": "v1", "type": "bar", "title": "Scores", "x": "department", "measures": ["median_score"]}
DEFINITION = {"include": "approved", "pages": [{"id": "p1", "name": "University", "visuals": [VISUAL]}]}


def body(name="Yearly report", **changes):
    return {"name": name, "definition": {**copy.deepcopy(DEFINITION), **changes}}


def test_others_see_a_report_only_as_it_was_published(as_admin, base, team, db):  # noqa: F811
    head, url = team["head"], f"{base}/statistics/reports"
    made = head.post(url, json=body(name="  Yearly report ")).json()
    one = f"{url}/{made['id']}"
    assert made["name"] == "Yearly report" and made["mine"] and made["published_at"] is None
    assert as_admin.get(url).json() == [] and as_admin.get(one).status_code == 404

    published = head.post(f"{one}/publish").json()
    assert published["published_at"] and not published["changed_since"]
    seen = as_admin.get(one).json()
    assert (seen["name"], seen["owner_name"], seen["mine"]) == ("Yearly report", "Head Person", False)

    # The owner's later changes stay theirs until published again
    changed = head.put(one, json=body(name="New name", pages=[{"id": "p1", "name": "Changed"}])).json()
    assert changed["changed_since"] and changed["definition"]["pages"][0]["name"] == "Changed"
    seen = as_admin.get(one).json()
    assert seen["name"] == "Yearly report" and seen["definition"]["pages"][0]["name"] == "University"
    assert as_admin.get(url).json()[0]["name"] == "Yearly report" and not as_admin.get(url).json()[0]["changed_since"]
    assert head.post(f"{one}/publish").status_code == 200
    assert as_admin.get(one).json()["name"] == "New name"

    for response in (as_admin.put(one, json=body()), as_admin.delete(one), as_admin.post(f"{one}/publish"),
                     as_admin.delete(f"{one}/publish")):
        assert response.status_code == 403 and response.json()["detail"]["code"] == "not_owner"

    assert head.delete(f"{one}/publish").json()["published_at"] is None
    assert as_admin.get(one).status_code == 404 and as_admin.put(one, json=body()).status_code == 404
    assert head.delete(one).status_code == 204 and head.get(one).status_code == 404

    actions = db.scalars(select(AuditLog.action).where(AuditLog.action.like("statistics_report.%"))
                         .order_by(AuditLog.id)).all()[-6:]
    assert [a.split(".")[1] for a in actions] == ["created", "published", "updated", "published", "unpublished",
                                                  "deleted"]


def test_a_report_keeps_sections_and_every_kind_of_analysis(base, team):  # noqa: F811
    other = "00000000-0000-4000-8000-000000000000"
    sources = [{"kind": "univariate", "x": "log:score"}, {"kind": "bivariate", "x": "department", "y": "score"},
               {"kind": "multivariate", "x": "regression", "y": "score", "variables": ["entries"], "impute": True},
               {"kind": "periods", "x": "score", "other_period_id": other, "other_form_ref": "isu-self-assessment"}]
    visuals = [{"id": "s", "type": "section", "section": "figures", "note": "Most forms are in."},
               *[{"id": f"a{i}", "type": "analysis", "source": s, "plot": "box", "top": i}
                 for i, s in enumerate(sources)]]
    made = team["head"].post(f"{base}/statistics/reports", json=body(
        level="department", language="ka", colour="green", pages=[{"id": "p1", "name": "A", "visuals": visuals}]))
    assert made.status_code == 201
    kept = made.json()["definition"]["pages"][0]["visuals"]
    assert kept[0]["note"] == "Most forms are in." and kept[4]["source"]["other_period_id"] == other
    kept = made.json()["definition"]
    assert (kept["level"], kept["language"], kept["colour"]) == ("department", "ka", "green")


def test_researchers_have_no_reports(base, team):  # noqa: F811
    url, nino = f"{base}/statistics/reports", team["nino"]
    made = team["head"].post(url, json=body()).json()
    team["head"].post(f"{url}/{made['id']}/publish")
    for response in (nino.get(url), nino.get(f"{url}/{made['id']}"), nino.post(url, json=body()),
                     nino.delete(f"{url}/{made['id']}")):
        assert response.status_code == 403


@pytest.mark.parametrize("changes", [
    {"pages": []}, {"pages": [{"id": "p1", "name": ""}]}, {"figures": [1]},
    {"pages": [{"id": "p1", "name": "A"}, {"id": "p1", "name": "B"}]},
    {"pages": [{"id": "p1", "name": "A", "drill": "galaxy"}]},
    {"pages": [{"id": "p1", "name": "A", "visuals": [{**VISUAL, "type": "pie3d"}]}]},
    {"pages": [{"id": "p1", "name": "A", "visuals": [{**VISUAL, "left": 8, "width": 6}]}]},
    {"pages": [{"id": "p1", "name": "A", "visuals": [VISUAL, VISUAL]}]},
    {"pages": [{"id": "p1", "name": "A", "visuals": [{**VISUAL, "id": f"v{i}"} for i in range(21)]}]},
    {"pages": [{"id": "p1", "name": "A", "visuals": [{**VISUAL, "type": "text", "text": "x" * 4001}]}]},
    {"pages": [{"id": "<script>", "name": "A"}]}, {"pages": [{"id": f"p{i}", "name": "A"} for i in range(13)]},
    {"measures": [{"id": "m", "name": "Share", "agg": "share"}]},
    {"measures": [{"id": "m", "name": "M", "agg": "mean"}]},
    {"measures": [{"id": "m", "name": "M", "agg": "exec", "field": "score"}]},
    {"filters": [{"field": "score", "min": "low"}]}, {"level": "galaxy"}, {"language": "fr"},
    {"colour": "#ff0000"},
    *[{"pages": [{"id": "p1", "name": "A", "visuals": [{"id": "v1", **wrong}]}]} for wrong in (
        {"type": "section"}, {"type": "section", "section": "salaries"}, {"type": "analysis"},
        {"type": "bar", "section": "figures"},
        {"type": "analysis", "source": {"kind": "bivariate", "x": "score"}},
        {"type": "analysis", "source": {"kind": "univariate", "x": "score"}, "plot": "pie3d"},
        {"type": "analysis", "source": {"kind": "multivariate", "x": "magic", "variables": ["score"]}},
        {"type": "analysis", "source": {"kind": "multivariate", "x": "pca", "variables": []}},
        {"type": "analysis", "source": {"kind": "periods", "x": "score"}},
        {"type": "section", "section": "figures", "note": "x" * 2001})]])
def test_a_report_is_checked_before_it_is_kept(base, team, changes):  # noqa: F811
    url = f"{base}/statistics/reports"
    assert team["head"].post(url, json=body(**changes)).status_code == 422
    assert team["head"].get(url).json() == []


def test_an_analysis_of_some_people_never_reaches_beyond_what_one_may_see(as_admin, base, team):  # noqa: F811
    evaluation_id, _ = submitted_form(as_admin, base, team)
    period_id = team["head"].get(f"{base}/evaluations/{evaluation_id}").json()["period"]["id"]
    ask = {"period_id": period_id, "form_ref": "isu-self-assessment", "kind": "univariate", "x": "score"}
    url, ids = f"{base}/statistics/analyze", team["ids"]
    assert team["head"].post(url, json=ask).json()["n"] == 1
    assert team["head"].post(url, json={**ask, "person_ids": [ids["nino"], ids["other"]]}).json()["n"] == 1
    assert team["head"].post(url, json={**ask, "person_ids": [ids["other"]]}).json()["n"] == 0
    assert team["head"].post(url, json={**ask, "person_ids": []}).json()["n"] == 0
    some = {**ask, "level": "department", "person_ids": [ids["other"]]}
    assert team["head"].post(f"{base}/statistics/dashboard", json=some).json()["kpis"]["people"] == 0
    assert team["head"].post(f"{base}/statistics/dataset", json=some).json()["rows"] == []
