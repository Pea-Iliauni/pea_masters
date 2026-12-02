"""Comparing two evaluation periods (app/statistics_periods.py): the paired tests against scipy and known answers, who
is compared, and who sees what."""

from datetime import timedelta

import numpy as np
import pytest
from scipy import stats as sps
from sqlalchemy import update

from app.evaluations import today
from app.models import EvaluationPeriod
from app.statistics_periods import holm, paired_test
from tests.api.test_evaluation_reviews import decide
from tests.api.test_sent_evaluations import add, period, send, team  # noqa: F401 (team is a fixture)

FORM = "isu-self-assessment"


# ---------- the statistics ----------

def test_a_clear_rise_uses_the_paired_t_test():
    before = np.array([50, 60, 70, 80, 90, 100, 110, 120.0])
    now = before + np.array([8, 9, 10, 10, 11, 11, 12, 13.0])
    result = paired_test(before, now)
    used = next(t for t in result["tests"] if t["used"])
    assert used["name"] == "Paired t-test" and used["p"] < 0.001
    assert result["p"] == pytest.approx(sps.ttest_rel(now, before).pvalue)
    assert result["verdict"].startswith("The values rose by 10.5 on average (p < 0.001)")
    assert result["effect"]["size"] == "large"


def test_a_few_huge_changes_use_wilcoxon():
    before = np.full(12, 100.0)
    now = before + np.array([1, 2, 1, 2, 1, 2, 1, 2, 1, 3, 2, 400.0])
    result = paired_test(before, now)
    assert next(t for t in result["tests"] if t["used"])["name"] == "Wilcoxon signed-rank"
    assert result["p"] == pytest.approx(sps.wilcoxon(now, before).pvalue)


def test_the_awkward_cases_have_an_answer_too():
    same = np.array([10.0, 20, 30, 40])
    assert paired_test(same, same)["verdict"] == "None of the 4 people's values changed."
    assert paired_test(same[:2], same[:2] + 5)["verdict"].startswith("At least 3 people")
    assert paired_test(np.array([]), np.array([]))["p"] is None
    everyone_plus_ten = paired_test(np.arange(8.0), np.arange(8.0) + 10)  # no spread: no t-test
    assert [t["name"] for t in everyone_plus_ten["tests"]] == ["Wilcoxon signed-rank"]
    assert everyone_plus_ten["effect"] is None and "rose by 10.0" in everyone_plus_ten["verdict"]


def test_p_values_are_corrected_for_testing_many_values():
    assert holm([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])
    assert holm([0.5, 0.9]) == [1.0, 1.0]
    assert holm([]) == []


# ---------- through the API ----------

def articles(client, number):
    """Fills in and submits this person's open form with this many articles (50 points each); returns ids to approve"""
    [brief] = [e for e in client.get("/api/v1/me/evaluations").json() if e["period"]["status"] == "open"]
    ids = [add(client, brief["id"], description=f"Article {i}").json()["id"] for i in range(number)]
    client.post(f"/api/v1/me/evaluations/{brief['id']}/submit", json={"confirm": True})
    return brief["id"], ids


@pytest.fixture
def two_years(as_admin, base, team, db):  # noqa: F811
    """Last year Nino (Computer Science) had 1 article and Other (Mathematics) 3; this year 3 and 2"""
    ids = {}
    for name, numbers_of in (("Last year", (1, 3)), ("This year", (3, 2))):
        p = period(as_admin, base, name=name)
        ids[name] = p["id"]
        send(as_admin, base, p["id"], [team["ids"]["nino"], team["ids"]["other"]])
        for person, number in zip(("nino", "other"), numbers_of, strict=True):
            evaluation_id, entries = articles(team[person], number)
            for entry in entries:
                assert decide(as_admin, base, evaluation_id, entry, "approved").status_code == 200
        if name == "Last year":  # over: a year before
            db.execute(update(EvaluationPeriod).where(EvaluationPeriod.id == p["id"]).values(
                starts_on=today() - timedelta(days=400), ends_on=today() - timedelta(days=300)))
            db.commit()
    return ids


def compare_body(ids, **extra):
    return {"period_id": ids["This year"], "form_ref": FORM, "other_period_id": ids["Last year"],
            "other_form_ref": FORM, "measure": "score", **extra}


def test_the_same_people_are_compared_earlier_period_first(as_admin, base, two_years):
    result = as_admin.post(f"{base}/statistics/compare", json=compare_body(two_years)).json()
    assert (result["before"]["name"], result["now"]["name"]) == ("Last year", "This year")
    assert [(p["name"], p["before"], p["now"], p["change"]) for p in result["people"]] == [
        ("Nino Researcher", 50, 150, 100), ("Other Researcher", 150, 100, -50)]
    assert (result["both"], result["only_before"], result["only_now"]) == (2, 0, 0)
    assert (result["rose"], result["fell"], result["same"]) == (1, 1, 0)
    score = next(m for m in result["measures"] if m["key"] == "score")
    assert (score["before"], score["now"], score["change"], score["n"]) == (100, 125, 25, 2)
    assert result["meets"] == {"n": 2, "before": 0, "now": 0, "gained": 0, "lost": 0, "p": None}
    assert any("“This year” hasn't closed yet" in w for w in result["warnings"])
    assert any("Only 2 people" in w for w in result["warnings"])
    assert not any("form changed" in w for w in result["warnings"])

    # Chosen the other way round, "before" is still the earlier one
    turned = {**compare_body(two_years), "period_id": two_years["Last year"],
              "other_period_id": two_years["This year"]}
    assert as_admin.post(f"{base}/statistics/compare", json=turned).json()["people"] == result["people"]

    by_department = as_admin.post(f"{base}/statistics/compare", json=compare_body(two_years, level="faculty")).json()
    assert [(g["label"], g["before"], g["now"]) for g in by_department["groups"]] == [
        ("Computer Science", 50, 150), ("Mathematics", 150, 100)]


def test_coordinators_compare_only_their_researchers(as_admin, base, team, two_years):  # noqa: F811
    mine = team["head"].post(f"{base}/statistics/compare", json=compare_body(two_years)).json()
    assert [p["name"] for p in mine["people"]] == ["Nino Researcher"] and mine["both"] == 1
    units = as_admin.get(f"{base}/units").json()
    math = next(u["id"] for u in units if u["name"]["en"] == "Mathematics")
    other = team["head"].post(f"{base}/statistics/compare", json=compare_body(two_years, unit_ids=[math]))
    assert other.json()["people"] == [] and other.json()["only_before"] == 0  # asking for another unit finds nobody
    assert team["nino"].post(f"{base}/statistics/compare", json=compare_body(two_years)).status_code == 403


def test_what_cannot_be_compared_is_refused(as_admin, base, two_years):
    url = f"{base}/statistics/compare"
    same = compare_body(two_years, other_period_id=two_years["This year"])
    assert as_admin.post(url, json=same).json()["detail"]["code"] == "same_period"
    assert as_admin.post(url, json=compare_body(two_years, measure="department")).status_code == 422
    missing = compare_body(two_years, other_period_id="00000000-0000-4000-8000-000000000000")
    assert as_admin.post(url, json=missing).status_code == 404


def test_a_board_can_keep_a_comparison(as_admin, base, two_years):
    url = f"{base}/statistics/boards"
    item = {"type": "analysis", "kind": "periods", "x": "score", "other_period_id": two_years["Last year"],
            "other_form_ref": FORM, "plot": "slope", "note": ""}
    made = as_admin.post(url, json={"name": "Two years", "definition": {"items": [item]}})
    assert made.status_code == 201
    assert made.json()["definition"]["items"][0]["other_period_id"] == two_years["Last year"]
    without = {k: v for k, v in item.items() if k != "other_period_id"}
    assert as_admin.post(url, json={"name": "Half", "definition": {"items": [without]}}).status_code == 422
