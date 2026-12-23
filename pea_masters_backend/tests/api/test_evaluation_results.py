"""A period's results, one row per person (app/evaluation_results.py): what coordinators and Admins download as
Excel. Only what was submitted counts; the people are those the caller sends forms to; every request is audited."""

from sqlalchemy import select

from app.models import AuditLog
from tests.api.test_evaluation_reviews import decide, submitted_form
from tests.api.test_sent_evaluations import period, send, team  # noqa: F401 (team is a fixture)


def results(client, base, period_id):
    return client.get(f"{base}/evaluation-periods/{period_id}/results")


def by_name(response):
    return {row["person"]["display_name"]: row for row in response.json()["rows"]}


def test_scores_count_submitted_entries_part_by_part(as_admin, base, team):  # noqa: F811
    evaluation_id, (first, second, _third) = submitted_form(as_admin, base, team)
    head = team["head"]
    period_id = head.get(f"{base}/evaluations/{evaluation_id}").json()["period"]["id"]
    decide(head, base, evaluation_id, first, "approved")
    decide(head, base, evaluation_id, second, "rejected", "Not your article.")

    nino = by_name(results(head, base, period_id))["Nino Researcher"]
    assert (nino["state"], nino["review_state"], nino["final_score"]) == ("submitted", None, None)
    assert (nino["entries"], nino["approved"], nino["rejected"], nino["waiting"]) == (3, 1, 1, 1)
    assert nino["score"] == 50  # the approved article (2.1 counts 50)
    assert nino["claimed"] >= nino["score"]  # every article sent, within the form's limits
    assert nino["total_minimum"] is None  # the ISU form has none, only minimums per part
    parts = {part["id"]: part for part in nino["parts"]}
    assert sum(part["score"] for part in nino["parts"]) == nino["score"]
    assert parts["research"]["score"] == 50 and parts["research"]["min"] == 60
    assert parts["teaching"]["score"] == 0

    # The review page shows the same, part by part
    review = head.get(f"{base}/evaluations/{evaluation_id}").json()
    assert [p["score"] for p in review["parts"]] == [p["score"] for p in nino["parts"]]
    assert review["total_minimum"] is None


def test_a_form_not_submitted_yet_has_its_state_but_no_scores(as_admin, base, team):  # noqa: F811
    p = period(as_admin, base)
    send(team["head"], base, p["id"], [team["ids"]["nino"]])
    evaluation_id = team["nino"].get("/api/v1/me/evaluations").json()[0]["id"]
    team["nino"].post(f"/api/v1/me/evaluations/{evaluation_id}/entries",
                      json={"item_id": "isu-2-1", "description": "Draft article"})

    nino = by_name(results(team["head"], base, p["id"]))["Nino Researcher"]
    assert nino["state"] == "draft" and nino["submitted_at"] is None
    # Drafts stay private: nothing of the entry counts until it's submitted
    assert (nino["score"], nino["claimed"], nino["parts"], nino["entries"]) == (None, None, [], 0)


def test_results_reach_only_the_people_one_sends_forms_to(as_admin, base, team):  # noqa: F811
    p = period(as_admin, base)
    assert set(by_name(results(team["head"], base, p["id"]))) == {"Nino Researcher"}  # not Mathematics
    everyone = by_name(results(as_admin, base, p["id"]))
    assert {"Nino Researcher", "Other Researcher"} <= set(everyone)
    assert everyone["Other Researcher"]["evaluation_id"] is None  # no form sent to them

    assert results(team["nino"], base, p["id"]).status_code == 403  # researchers can't


def test_every_request_is_audited(as_admin, base, team, db):  # noqa: F811
    p = period(as_admin, base)
    results(team["head"], base, p["id"])
    rows = select(AuditLog).where(AuditLog.action == "evaluation_results.read").order_by(AuditLog.id)
    row = db.scalars(rows).all()[-1]
    assert str(row.entity_id) == p["id"] and str(row.actor_user_id) == team["ids"]["head"]
    assert row.acting_role == "coordinator"
