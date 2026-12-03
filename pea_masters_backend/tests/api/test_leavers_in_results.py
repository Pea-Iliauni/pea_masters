"""Whose results count. People who leave stay in the results of the periods they took part in (statistics and the
results download), and only there: they get no new forms, and Coordinators see only those who left their own
department. Everyone's own form counts for them too, so everyone gets the same figures."""

from datetime import timedelta

import pytest
from sqlalchemy import update

from app.evaluations import today
from app.models import EvaluationPeriod
from tests.api.test_evaluation_reviews import decide, finish
from tests.api.test_sent_evaluations import add, period, send, team  # noqa: F401 (team is a fixture)

FORM = "isu-self-assessment"


@pytest.fixture
def past(as_admin, base, team, db):  # noqa: F811
    """A period that's over, for which Nino and Other submitted a form each with one approved article"""
    p = period(as_admin, base)
    send(as_admin, base, p["id"], [team["ids"]["nino"], team["ids"]["other"]])
    evaluations = {}
    for name in ("nino", "other"):
        evaluation_id = team[name].get("/api/v1/me/evaluations").json()[0]["id"]
        entry = add(team[name], evaluation_id).json()["id"]
        team[name].post(f"/api/v1/me/evaluations/{evaluation_id}/submit", json={"confirm": True})
        assert decide(as_admin, base, evaluation_id, entry, "approved").status_code == 200
        evaluations[name] = evaluation_id
    db.execute(update(EvaluationPeriod).where(EvaluationPeriod.id == p["id"]).values(
        starts_on=today() - timedelta(days=90), ends_on=today() - timedelta(days=30)))
    db.commit()
    return {"id": p["id"], "evaluations": evaluations}


def leave(as_admin, base, team, name):  # noqa: F811
    assert as_admin.post(f"{base}/people/{team['ids'][name]}/deactivate", json={"reason": None}).status_code == 200


def names(client, base, period_id, include="submitted"):
    rows = client.post(f"{base}/statistics/dataset", json={
        "period_id": period_id, "form_ref": FORM, "include": include}).json()["rows"]
    return sorted(r["name"] for r in rows)


def downloaded(client, base, period_id):
    rows = client.get(f"{base}/evaluation-periods/{period_id}/results").json()["rows"]
    return sorted(r["person"]["display_name"] for r in rows if r["evaluation_id"])


def test_past_results_stay_the_same_when_someone_leaves(as_admin, base, team, past):  # noqa: F811
    ask = {"period_id": past["id"], "form_ref": FORM, "level": "university"}
    before = as_admin.post(f"{base}/statistics/dashboard", json=ask).json()
    sets = as_admin.get(f"{base}/statistics/sets").json()
    leave(as_admin, base, team, "nino")
    after = as_admin.post(f"{base}/statistics/dashboard", json=ask).json()
    for part in ("kpis", "distribution", "statuses", "groups", "parts", "items"):
        assert after[part] == before[part], part
    assert as_admin.get(f"{base}/statistics/sets").json() == sets
    everyone = ["Nino Researcher", "Other Researcher"]
    assert names(as_admin, base, past["id"]) == downloaded(as_admin, base, past["id"]) == everyone
    rows = as_admin.post(f"{base}/statistics/dataset", json={"period_id": past["id"], "form_ref": FORM}).json()["rows"]
    assert {r["name"]: r["department"] for r in rows}["Nino Researcher"] == "Computer Science"


def test_coordinators_keep_only_who_left_their_own_department(as_admin, base, team, past):  # noqa: F811
    leave(as_admin, base, team, "nino")
    leave(as_admin, base, team, "other")
    assert names(team["head"], base, past["id"]) == downloaded(team["head"], base, past["id"]) == ["Nino Researcher"]


def test_who_leaves_before_the_end_counts_only_once_approved(as_admin, base, team, past, db):  # noqa: F811
    open_again = update(EvaluationPeriod).where(EvaluationPeriod.id == past["id"]).values(
        ends_on=today() + timedelta(days=30))
    db.execute(open_again)
    db.commit()
    finish(as_admin, base, past["evaluations"]["other"], "approved")
    leave(as_admin, base, team, "nino")
    leave(as_admin, base, team, "other")
    assert names(as_admin, base, past["id"], "sent") == downloaded(as_admin, base, past["id"]) == ["Other Researcher"]
    [choice] = as_admin.get(f"{base}/statistics/sets").json()
    assert (choice["forms"][0]["sent"], choice["forms"][0]["approved"]) == (1, 1)


def test_leavers_get_no_new_forms_and_come_back_as_before(as_admin, base, team, past):  # noqa: F811
    leave(as_admin, base, team, "nino")
    new = period(as_admin, base, name="New period")
    roster = as_admin.get(f"{base}/evaluation-periods/{new['id']}/evaluations").json()
    assert "Nino Researcher" not in [r["person"]["display_name"] for r in roster]
    shown = [r["person"]["display_name"]
             for r in as_admin.get(f"{base}/evaluation-periods/{new['id']}/results").json()["rows"]]
    assert "Nino Researcher" not in shown  # no form there, so nothing to show
    as_admin.post(f"{base}/people/{team['ids']['nino']}/reactivate", json={"reason": None})
    assert "Nino Researcher" in names(as_admin, base, past["id"])


def test_everyone_gets_the_same_figures_their_own_form_included(as_admin, base, team, past, admin, make_user,  # noqa: F811
                                                                signed_in):
    """Two Admins, one of whom filled in a form, and a Coordinator who did: their own forms count for them too"""
    second = signed_in(make_user(email="second.admin@iliauni.edu.ge", roles=("admin", "member"), status="active"))
    p = period(as_admin, base, name="Now")
    send(second, base, p["id"], [str(admin.id), team["ids"]["head"], team["ids"]["nino"]])
    for client in (as_admin, team["head"], team["nino"]):
        [mine] = [e for e in client.get("/api/v1/me/evaluations").json() if e["period"]["id"] == p["id"]]
        add(client, mine["id"])
        assert client.post(f"/api/v1/me/evaluations/{mine['id']}/submit", json={"confirm": True}).status_code == 200
    assert len(names(as_admin, base, p["id"])) == 3
    assert names(as_admin, base, p["id"]) == names(second, base, p["id"])
    assert downloaded(as_admin, base, p["id"]) == downloaded(second, base, p["id"])
    assert names(team["head"], base, p["id"]) == ["Head Person", "Nino Researcher"]

    # Counting isn't reviewing: nobody sends to or reviews themselves
    [own] = [e for e in as_admin.get("/api/v1/me/evaluations").json() if e["period"]["id"] == p["id"]]
    assert as_admin.get(f"{base}/evaluations/{own['id']}").status_code == 403
    roster = as_admin.get(f"{base}/evaluation-periods/{p['id']}/evaluations").json()
    assert str(admin.id) not in [r["person"]["id"] for r in roster]
