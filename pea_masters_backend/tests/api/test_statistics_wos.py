"""Web of Science numbers in Statistics: only saved answers are read, and asking for them is a step of its own.
Clarivate is replaced by a fake author search."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app import statistics_wos
from app.models import WosAuthorSearch
from app.wos import saved_totals
from tests.api.helpers import error_code
from tests.api.test_research_output import clarivate, record  # noqa: F401 (clarivate is a fixture)
from tests.api.test_sent_evaluations import period, send, team  # noqa: F401 (team is a fixture)

FORM = "isu-self-assessment"
KEYS = ("wos_documents", "wos_citations", "wos_h_index")


@pytest.fixture
def forms(as_admin, base, team, clarivate, monkeypatch):  # noqa: F811
    """Nino and Other have a form and an identifier (3 documents and 1), Head has a form and no identifier"""
    monkeypatch.setattr(statistics_wos, "PAGE_PAUSE", 0)
    for name, identifier in (("nino", "AAA-1111-2020"), ("other", "CCC-3333-2020")):
        assert team[name].put("/api/v1/me/profile/identifiers", json={"researcher_id": identifier}).status_code == 200
    p = period(as_admin, base)
    send(as_admin, base, p["id"], [team["ids"][n] for n in ("nino", "other", "head")])
    return {"period_id": p["id"], "form_ref": FORM, "include": "sent"}


def ask(client, base, forms, **more):
    return client.post(f"{base}/statistics/web-of-science", json={**forms, **more})


def numbers(client, base, forms):
    rows = client.post(f"{base}/statistics/dataset", json=forms).json()["rows"]
    return {r["name"]: tuple(r.get(k) for k in KEYS) for r in rows}


def status(client, base, forms):
    return client.post(f"{base}/statistics/dashboard", json=forms).json()["web_of_science"]


def test_numbers_appear_once_asked_for_and_missing_isnt_zero(as_admin, base, forms, clarivate):  # noqa: F811
    nothing = (None, None, None)
    assert set(numbers(as_admin, base, forms).values()) == {nothing}
    assert clarivate.queries == []  # looking at statistics asks nothing
    before = status(as_admin, base, forms)
    assert (before["available"], before["people"], before["searchable"], before["checked"]) == (True, 3, 2, 0)

    assert ask(as_admin, base, forms).json() == {"checked": 2, "failed": 0, "left": 0, "after": None}
    assert numbers(as_admin, base, forms) == {
        "Nino Researcher": (3, 15, 2), "Other Researcher": (1, 7, 1), "Head Person": nothing}
    now = status(as_admin, base, forms)
    assert now["checked"] == 2 and now["oldest"]
    # Only documents from the period's publication years were asked for
    p = as_admin.post(f"{base}/statistics/dashboard", json=forms).json()["period"]
    assert all(q.endswith(f"PY=({p['publication_from']}-{p['publication_to']})") for q in clarivate.queries)

    described = as_admin.post(f"{base}/statistics/analyze", json={
        **forms, "kind": "univariate", "x": "wos_citations"}).json()
    assert (described["n"], described["missing"], described["mean"]) == (2, 1, 11)


def test_zero_documents_is_a_zero(as_admin, base, forms, team, clarivate):  # noqa: F811
    team["nino"].put("/api/v1/me/profile/identifiers", json={"researcher_id": "ZZZ-9999-2020"})
    ask(as_admin, base, forms)
    assert numbers(as_admin, base, forms)["Nino Researcher"] == (0, 0, 0)


def test_answers_are_kept_and_asked_for_again_after_a_day(as_admin, base, forms, clarivate, db):  # noqa: F811
    ask(as_admin, base, forms)
    assert ask(as_admin, base, forms).json()["checked"] == 0
    assert len(clarivate.queries) == 2
    db.execute(update(WosAuthorSearch).values(fetched_at=datetime.now(UTC) - timedelta(days=2)))
    db.commit()
    assert numbers(as_admin, base, forms)["Nino Researcher"] == (3, 15, 2)  # old, still shown
    assert ask(as_admin, base, forms).json()["checked"] == 2


def test_a_long_list_is_done_in_steps_and_always_ends(as_admin, base, forms, clarivate, monkeypatch):  # noqa: F811
    monkeypatch.setattr(statistics_wos, "MOST", 1)
    clarivate.failing.add("AAA-1111-2020")
    first = ask(as_admin, base, forms).json()
    second = ask(as_admin, base, forms, after=first["after"]).json()
    assert first["left"] == 1 and (second["left"], second["after"]) == (0, None)
    assert (first["checked"] + second["checked"], first["failed"] + second["failed"]) == (1, 1)
    found = numbers(as_admin, base, forms)
    assert found["Other Researcher"] == (1, 7, 1) and found["Nino Researcher"] == (None, None, None)


def test_it_stops_when_web_of_science_is_down_or_not_set_up(as_admin, base, forms, clarivate, monkeypatch):  # noqa: F811
    monkeypatch.setattr(statistics_wos, "DOWN", 2)
    clarivate.failing.update(("AAA-1111-2020", "CCC-3333-2020"))
    response = ask(as_admin, base, forms)
    assert response.status_code == 503 and error_code(response) == "wos_unavailable"
    monkeypatch.setattr(statistics_wos.author_records.__globals__["settings"], "clarivate_api_key", "")
    assert status(as_admin, base, forms)["available"] is False
    assert error_code(ask(as_admin, base, forms)) == "wos_not_configured"


def test_coordinators_ask_only_about_their_own_researchers(base, forms, team, clarivate):  # noqa: F811
    assert ask(team["head"], base, forms).json()["checked"] == 1  # Nino
    assert len(clarivate.queries) == 1 and "AAA-1111-2020" in clarivate.queries[0]
    assert "Other Researcher" not in numbers(team["head"], base, forms)
    assert ask(team["nino"], base, forms).status_code == 403


def test_totals_survive_records_without_citations(db):
    db.add(WosAuthorSearch(query="q", total=3, hits=[
        record("a", 2025, 5), {"uid": "b", "citations": []}, {"uid": "c"}]))
    db.commit()
    metrics, _ = saved_totals(db, ["q", "unknown"])["q"]
    assert metrics.model_dump() == {"documents": 3, "times_cited": 5, "h_index": 1}
    assert saved_totals(db, []) == {}
