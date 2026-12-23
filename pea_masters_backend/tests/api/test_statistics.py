"""Statistics (app/statistics.py): the evaluation set and its dataset, who sees what, and the statistics themselves
checked against values worked out by hand or known from their definition."""

import numpy as np
import pytest
from scipy.stats import norm
from sqlalchemy import select

from app.models import AuditLog
from app.statistics import compare_groups, correlation, crosstab, describe
from tests.api.test_evaluation_reviews import decide, submitted_form
from tests.api.test_sent_evaluations import period, send, team  # noqa: F401 (team is a fixture)


def rows_of(**columns):
    """Rows for the statistics functions: rows_of(score=[...], department=[...]) gives one dict per position"""
    n = len(next(iter(columns.values())))
    return [{"name": f"Person {i}", **{k: v[i] for k, v in columns.items()}} for i in range(n)]


def set_body(period_id, include="submitted", **extra):
    return {"period_id": period_id, "form_ref": "isu-self-assessment", "include": include, **extra}


# ---------- the statistics ----------

def test_describe_gives_centre_spread_shape_and_flags_the_outlier():
    values = [10, 12, 12, 13, 14, 15, 15, 15, 16, 18, 95]
    result = describe(rows_of(score=values + [None]), "score")
    assert (result["n"], result["missing"]) == (11, 1)
    assert result["mean"] == pytest.approx(np.mean(values), abs=1e-3)
    assert (result["median"], result["mode"], result["min"], result["max"]) == (15, [15], 10, 95)
    assert result["sd"] == pytest.approx(np.std(values, ddof=1), abs=1e-3)
    assert result["q3"] - result["q1"] == pytest.approx(result["iqr"], abs=1e-3)
    assert result["skewness"] > 2 and "right-skewed" in result["shape"]
    assert result["normality"]["normal"] is False
    assert {(o["name"], o["value"]) for o in result["outliers"]} == {("Person 10", 95)}  # flagged, not removed
    assert sum(b["count"] for b in result["histogram"]) == 11
    assert len(result["qq"]) == 11 and result["density"]


def test_a_perfect_line_is_a_very_strong_relationship():
    result = correlation(rows_of(x=[1, 2, 3, 4, 5, 6], y=[3, 5, 7, 9, 11, 13]), "x", "y")
    assert result["spearman"]["rho"] == 1 and result["pearson"]["r"] == 1
    assert result["line"] == {"slope": 2.0, "intercept": 1.0, "r2": 1.0}
    assert result["verdict"].startswith("A very strong positive relationship")
    assert "isn't a cause" in result["verdict"]
    assert any("Only 6 people" in w for w in result["warnings"])


def test_comparing_two_normal_groups_uses_welchs_t_test():
    shape = norm.ppf((np.arange(1, 31) - 0.5) / 30)  # normal quantiles: textbook normal groups, not random ones
    a, b = (100 + 10 * shape).round(2).tolist(), (130 + 10 * shape).round(2).tolist()
    result = compare_groups(rows_of(dept=["A"] * 30 + ["B"] * 30, score=a + b), "dept", "score")
    used = next(t for t in result["tests"] if t["used"])
    assert used["name"] == "Welch's t-test" and used["p"] < 0.001
    assert result["effect"]["name"] == "Cohen's d" and result["effect"]["size"] == "large"
    assert result["verdict"].startswith("The groups differ")


def test_skewed_groups_use_kruskal_wallis_and_small_groups_are_warned_about():
    skewed = [1, 1, 1, 2, 2, 3, 40]
    rows = rows_of(dept=["A"] * 7 + ["B"] * 7 + ["C"] * 3, score=skewed + [s + 1 for s in skewed] + [5, 6, 7])
    result = compare_groups(rows, "dept", "score")
    assert next(t for t in result["tests"] if t["used"])["name"] == "Kruskal–Wallis"
    assert result["effect"]["name"] == "η² (eta squared)"
    assert result["warnings"] == ["C: only 3 people."]


def test_a_small_two_by_two_table_uses_fishers_exact_test():
    rows = rows_of(meets=["Yes"] * 6 + ["No"] * 6, dept=["A"] * 5 + ["B"] + ["B"] * 5 + ["A"])
    result = crosstab(rows, "dept", "meets")
    assert result["counts"] == [[1, 5], [5, 1]]  # A: 1 No, 5 Yes; B: 5 No, 1 Yes
    assert next(t for t in result["tests"] if t["used"])["name"] == "Fisher's exact test"
    assert result["effect"]["name"] == "Cramér's V"


# ---------- the evaluation set, scope and audit ----------

def test_the_dataset_has_one_row_per_submitted_form(as_admin, base, team, db):  # noqa: F811
    evaluation_id, (first, second, _third) = submitted_form(as_admin, base, team)
    head = team["head"]
    decide(head, base, evaluation_id, first, "approved")
    decide(head, base, evaluation_id, second, "rejected", "Not yours.")
    period_id = head.get(f"{base}/evaluations/{evaluation_id}").json()["period"]["id"]

    [choice] = head.get(f"{base}/statistics/sets").json()
    assert choice["period"]["id"] == period_id
    assert [(f["form_ref"], f["sent"], f["submitted"]) for f in choice["forms"]] == [("isu-self-assessment", 1, 1)]

    data = head.post(f"{base}/statistics/dataset", json=set_body(period_id)).json()
    [row] = data["rows"]
    assert (row["name"], row["department"], row["status"]) == ("Nino Researcher", "Computer Science",
                                                               "Waiting for review")
    assert (row["score"], row["entries"], row["approved"], row["rejected"], row["rejection_rate"]) == (
        50, 3, 1, 1, 50)
    assert row["part:research"] == 50 and row["meets:research"] == "No" and row["meets_minimum"] is None
    assert data["overview"]["rows"] == 1 and data["total_minimum"] is None
    assert {v["key"] for v in data["variables"]} >= {"score", "part:teaching", "department", "meets_minimum"}

    # Approved only: none yet
    assert head.post(f"{base}/statistics/dataset", json=set_body(period_id, "approved")).json()["rows"] == []
    # The download is audited
    rows = select(AuditLog).where(AuditLog.action == "statistics.dataset_read").order_by(AuditLog.id)
    row = db.scalars(rows).all()[-1]
    assert str(row.actor_user_id) == team["ids"]["head"] and row.acting_role == "coordinator"


def test_drafts_stay_private(as_admin, base, team):  # noqa: F811
    p = period(as_admin, base)
    send(team["head"], base, p["id"], [team["ids"]["nino"]])
    evaluation_id = team["nino"].get("/api/v1/me/evaluations").json()[0]["id"]
    team["nino"].post(f"/api/v1/me/evaluations/{evaluation_id}/entries",
                      json={"item_id": "isu-2-1", "description": "Draft"})
    assert team["head"].post(f"{base}/statistics/dataset", json=set_body(p["id"])).json()["rows"] == []
    [row] = team["head"].post(f"{base}/statistics/dataset", json=set_body(p["id"], "sent")).json()["rows"]
    assert row["status"] == "Not submitted yet" and row.get("score") is None and row.get("entries") is None


def test_coordinators_see_only_their_researchers_and_researchers_nothing(as_admin, base, team):  # noqa: F811
    p = period(as_admin, base)
    as_admin.post(f"{base}/evaluation-periods/{p['id']}/evaluations",
                  json={"form_id": "isu-self-assessment", "user_ids": [team["ids"]["nino"], team["ids"]["other"]]})
    everyone = as_admin.post(f"{base}/statistics/dataset", json=set_body(p["id"], "sent")).json()["rows"]
    assert {r["name"] for r in everyone} == {"Nino Researcher", "Other Researcher"}

    # Asking for Mathematics by id doesn't widen a Computer Science coordinator's reach
    math = next(r for r in everyone if r["name"] == "Other Researcher")
    units = as_admin.get(f"{base}/units").json()
    math_id = next(u["id"] for u in units if u["name"]["en"] == "Mathematics")
    mine = team["head"].post(f"{base}/statistics/dataset", json=set_body(p["id"], "sent", unit_ids=[math_id]))
    assert mine.json()["rows"] == [] and math["department"] == "Mathematics"

    for path, body in [("/statistics/sets", None), ("/statistics/dataset", set_body(p["id"])),
                       ("/statistics/dashboard", set_body(p["id"])),
                       ("/statistics/analyze", {**set_body(p["id"]), "kind": "univariate", "x": "score"})]:
        response = team["nino"].get(f"{base}{path}") if body is None else team["nino"].post(f"{base}{path}", json=body)
        assert response.status_code == 403, path


def test_analyses_and_dashboards_through_the_api(as_admin, base, team):  # noqa: F811
    evaluation_id, (first, _second, _third) = submitted_form(as_admin, base, team)
    head = team["head"]
    decide(head, base, evaluation_id, first, "approved")
    period_id = head.get(f"{base}/evaluations/{evaluation_id}").json()["period"]["id"]

    one = head.post(f"{base}/statistics/analyze", json={**set_body(period_id), "kind": "univariate", "x": "score"})
    assert one.json()["kind"] == "univariate-number" and one.json()["n"] == 1
    two = head.post(f"{base}/statistics/analyze",
                    json={**set_body(period_id), "kind": "bivariate", "x": "department", "y": "score"})
    assert two.json()["kind"] == "category-number"
    bad = head.post(f"{base}/statistics/analyze", json={**set_body(period_id), "kind": "univariate", "x": "salary"})
    assert bad.status_code == 422

    board = head.post(f"{base}/statistics/dashboard", json={**set_body(period_id), "level": "department"}).json()
    assert board["names_ka"]["ISU School of Technology academic staff self-assessment form - 2023"]
    assert board["kpis"]["people"] == 1 and board["kpis"]["submitted"] == 1
    assert [i["label"] for i in board["items"]][0].startswith("2.1")
    person = head.post(f"{base}/statistics/dashboard", json={
        **set_body(period_id), "level": "person", "person_id": team["ids"]["nino"]}).json()["person"]
    score = next(c for c in person["compare"] if c["key"] == "score")
    assert (score["value"], score["department_percentile"], score["minimum"]) == (50, 100, None)


def test_report_downloads_are_audited_and_need_the_same_access(as_admin, base, team, db):  # noqa: F811
    p = period(as_admin, base)
    body = {**set_body(p["id"]), "level": "department", "format": "pdf", "sections": ["figures", "parts"],
            "analyses": 2}
    assert team["head"].post(f"{base}/statistics/report", json=body).status_code == 204
    rows = select(AuditLog).where(AuditLog.action == "statistics.report_downloaded").order_by(AuditLog.id)
    row = db.scalars(rows).all()[-1]
    assert row.after["format"] == "pdf" and row.after["sections"] == ["figures", "parts"]
    assert row.after["analyses"] == 2 and row.acting_role == "coordinator"
    assert team["nino"].post(f"{base}/statistics/report", json=body).status_code == 403
