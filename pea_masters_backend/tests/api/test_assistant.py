"""EVA, the AI assistant: Admin settings, who gets it, limits, the dashboard's fixed checks, and the tools' scope.
The AI itself is the stand-in (ASSISTANT_FAKE, tests/api/conftest.py): nothing is sent to Anthropic."""

import json
import uuid

import pytest

from app import assistant
from app.assistant_model import FakeModel, Text, ToolUse, Usage
from app.assistant_tools import run_tool, tools_for
from app.authz import load_actor
from app.models import AssistantUsage, Profile, ResearchOutput, User
from app.suggestions import Scope
from tests.api.helpers import add_department, as_person, error_code, register


def switch_on(as_admin, base, roles=("member", "coordinator", "admin"), **changes):
    body = {"roles": list(roles), "daily_limit": 30, "monthly_limit": 3000, "model": "claude-sonnet-5-5", **changes}
    response = as_admin.put(f"{base}/assistant/settings", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def events(response):
    assert response.status_code == 200, response.text
    return [json.loads(line) for line in response.text.splitlines() if line]


def ask(client, question="How many publications do I have?", **extra):
    return client.post("/api/v1/me/assistant/chat",
                       json={"messages": [{"role": "user", "content": question}], "language": "EN", **extra})


@pytest.fixture
def researcher_in(as_admin, base, signed_in, db):
    """A Researcher in a department, signed in"""
    department = add_department(as_admin, base, "Physics")
    person = register(as_admin, base, "lela.k@iliauni.edu.ge", department_id=department, name="Lela Kapanadze").json()
    return as_person(signed_in, db, person), person, department


# --- settings ---------------------------------------------------------------------------------------------------

def test_off_by_default(as_admin, base, researcher_in):
    researcher, _, _ = researcher_in
    settings = as_admin.get(f"{base}/assistant/settings").json()
    assert settings["roles"] == [] and settings["model"] == "claude-sonnet-5-5" and settings["daily_limit"] == 30
    assert settings["connected"] is True  # the stand-in counts as connected
    me = researcher.get("/api/v1/me/assistant").json()
    assert me == {"enabled": False, "available": False, "organization_id": None, "role": None, "daily_limit": 0,
                  "used_today": 0, "attention": None, "days_left": None}
    assert error_code(ask(researcher)) == "assistant_off"
    assert researcher.get("/api/v1/me/suggestions").json() == {"items": []}


def test_only_admins_change_settings(as_admin, base, researcher_in, db):
    researcher, _, _ = researcher_in
    assert researcher.get(f"{base}/assistant/settings").status_code == 403
    assert researcher.put(f"{base}/assistant/settings", json={
        "roles": ["member"], "daily_limit": 5, "monthly_limit": 10, "model": "claude-haiku-5-5"}).status_code == 403
    saved = switch_on(as_admin, base, roles=["member", "admin"], model="claude-haiku-5-5", daily_limit=5)
    assert saved["roles"] == ["admin", "member"] and saved["model"] == "claude-haiku-5-5"
    bad = as_admin.put(f"{base}/assistant/settings", json={
        "roles": ["member"], "daily_limit": 5, "monthly_limit": 10, "model": "gpt-6"})
    assert bad.status_code == 422


def test_switched_on_per_role(as_admin, base, researcher_in, org):
    researcher, _, _ = researcher_in
    switch_on(as_admin, base, roles=["coordinator"])
    assert researcher.get("/api/v1/me/assistant").json()["enabled"] is False
    switch_on(as_admin, base, roles=["member"])
    me = researcher.get("/api/v1/me/assistant").json()
    assert me["available"] is True and me["role"] == "member" and me["organization_id"] == str(org.id)
    # The Admin is also a Researcher: with EVA on for Researchers only, they get the Researcher's tools
    assert as_admin.get("/api/v1/me/assistant").json()["role"] == "member"


# --- asking -----------------------------------------------------------------------------------------------------------

def test_asking_streams_an_answer_and_counts_it(as_admin, base, researcher_in, db, org):
    researcher, person, _ = researcher_in
    switch_on(as_admin, base)
    found = events(ask(researcher, "What is missing on my profile?"))
    assert found[0] == {"type": "tool", "name": "get_my_profile"}
    text = "".join(e["text"] for e in found if e["type"] == "text")
    assert "Lela Kapanadze" in text and "What is missing on my profile?" in text
    assert found[-1] == {"type": "done", "used_today": 1, "daily_limit": 30}
    usage = db.query(AssistantUsage).one()
    assert usage.user_id == uuid.UUID(person["id"]) and usage.questions == 1 and usage.input_tokens > 0
    assert researcher.get("/api/v1/me/assistant").json()["used_today"] == 1
    assert as_admin.get(f"{base}/assistant/settings").json()["used_this_month"] == 1


def test_daily_and_monthly_limits(as_admin, base, researcher_in):
    researcher, _, _ = researcher_in
    switch_on(as_admin, base, daily_limit=2)
    events(ask(researcher))
    events(ask(researcher))
    refused = ask(researcher)
    assert refused.status_code == 429 and error_code(refused) == "assistant_daily_limit"
    switch_on(as_admin, base, daily_limit=10, monthly_limit=2)
    assert error_code(ask(researcher)) == "assistant_monthly_limit"


def test_conversation_shape_is_checked(as_admin, base, researcher_in):
    researcher, _, _ = researcher_in
    switch_on(as_admin, base)
    ends_with_answer = researcher.post("/api/v1/me/assistant/chat", json={"messages": [
        {"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello"}]})
    assert ends_with_answer.status_code == 422
    too_long = ask(researcher, "x" * 4001)
    assert too_long.status_code == 422
    follow_up = researcher.post("/api/v1/me/assistant/chat", json={"messages": [
        {"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello"},
        {"role": "user", "content": "And my ORCID?"}]})
    assert events(follow_up)[-1]["type"] == "done"


def test_not_connected(as_admin, base, researcher_in, monkeypatch):
    researcher, _, _ = researcher_in
    switch_on(as_admin, base)
    monkeypatch.setattr(assistant.settings, "assistant_fake", False)
    monkeypatch.setattr(assistant.settings, "anthropic_api_key", "")
    assert researcher.get("/api/v1/me/assistant").json()["available"] is False
    response = ask(researcher)
    assert response.status_code == 503 and error_code(response) == "assistant_not_connected"


def test_failure_is_reported_and_tokens_counted(as_admin, base, researcher_in, monkeypatch, db):
    researcher, _, _ = researcher_in
    switch_on(as_admin, base)

    class Broken(FakeModel):
        def run(self, **kwargs):
            yield Text("Half an ans")
            yield Usage(100, 7)
            raise RuntimeError("connection dropped")
    monkeypatch.setattr(assistant, "chat_model", lambda key, fake: Broken())
    found = events(ask(researcher))
    assert [e["type"] for e in found] == ["text", "error", "done"]
    assert db.query(AssistantUsage).one().output_tokens == 7


def test_model_gets_settings_language_and_role_tools(as_admin, base, researcher_in, monkeypatch):
    researcher, _, _ = researcher_in
    switch_on(as_admin, base, model="claude-haiku-5-5")
    seen = {}

    class Spy(FakeModel):
        def run(self, *, model, system, messages, tools, run_tool):
            seen.update(model=model, system=system, tools=[t["name"] for t in tools])
            yield ToolUse("get_people_overview")
            seen["refused"] = run_tool("get_people_overview", {})  # not a Researcher's tool
            yield Usage(1, 1)
    monkeypatch.setattr(assistant, "chat_model", lambda key, fake: Spy())
    events(researcher.post("/api/v1/me/assistant/chat", json={
        "messages": [{"role": "user", "content": "გამარჯობა"}], "language": "KA", "page": "/profile"}))
    assert seen["model"] == "claude-haiku-5-5"
    assert seen["system"][1]["cache_control"] == {"type": "ephemeral"}  # instructions + the role's guide
    assert "Answer in Georgian" in seen["system"][2]["text"] and "/profile" in seen["system"][2]["text"]
    assert "get_people_overview" not in seen["tools"] and "get_my_evaluations" in seen["tools"]
    assert seen["refused"][1] is True


# --- tools: only what the person could already see ------------------------------------------------------------

def scope_for(db, person_id, org, role):
    user = db.get(User, person_id)
    return Scope(actor=load_actor(db, user), organization_id=org.id, role=role)


def test_research_output_tool_reads_only_own(db, org, researcher_in, admin):
    _, person, _ = researcher_in
    db.add_all([ResearchOutput(user_id=uuid.UUID(person["id"]), kind="publication", subtype="Journal article",
                               title="Mine", year=2026),
                ResearchOutput(user_id=admin.id, kind="publication", subtype="Journal article", title="Not mine",
                               year=2026)])
    db.commit()
    answer, failed = run_tool(db, scope_for(db, person["id"], org, "member"), "get_my_research_outputs",
                              {"year_from": 2020})
    assert not failed and [o["title"] for o in json.loads(answer)["outputs"]] == ["Mine"]
    _, failed = run_tool(db, scope_for(db, person["id"], org, "member"), "get_my_research_outputs",
                         {"year_from": "all"})
    assert failed


def test_coordinator_sees_only_their_researchers_and_no_scores(as_admin, base, signed_in, db, org, researcher_in):
    _, lela, physics = researcher_in
    chemistry = add_department(as_admin, base, "Chemistry")
    register(as_admin, base, "outsider@iliauni.edu.ge", department_id=chemistry, name="Giorgi Outsider")
    coordinator = register(as_admin, base, "coord@iliauni.edu.ge", roles=("coordinator", "member"),
                           department_id=physics, coordinates=physics, name="Nana Coordinator").json()
    answer, failed = run_tool(db, scope_for(db, coordinator["id"], org, "coordinator"), "get_people_overview", {})
    overview = json.loads(answer)
    assert not failed and [p["name"] for p in overview["people"]] == ["Lela Kapanadze"]
    assert "score" not in json.dumps(overview)
    assert "@" not in json.dumps(overview)  # no email addresses


# --- the dashboard's fixed checks -------------------------------------------------------------------------------

def test_suggestions_for_an_empty_profile_then_a_filled_one(as_admin, base, researcher_in, db):
    researcher, person, _ = researcher_in
    switch_on(as_admin, base)
    codes = [s["code"] for s in researcher.get("/api/v1/me/suggestions").json()["items"]]
    assert codes == ["no_orcid", "no_biography", "no_photo", "no_research_interests", "no_outputs"]
    user_id = uuid.UUID(person["id"])
    profile = db.get(Profile, user_id) or Profile(user_id=user_id)
    profile.identifiers = {"orcid": "0000-0002-1825-0097"}
    profile.biography = {"en": "<p>Physicist.</p>"}
    profile.research = {"interests": ["optics"]}
    db.add(profile)
    db.add_all([ResearchOutput(user_id=user_id, kind="publication", subtype="Journal article", title="Old", year=2019),
                ResearchOutput(user_id=user_id, kind="publication", subtype="Journal article", title="Old 2",
                               year=2018, doi="10.1000/x")])
    db.commit()
    items = researcher.get("/api/v1/me/suggestions").json()["items"]
    assert [(s["code"], s["count"]) for s in items] == [("no_doi", 1), ("no_photo", 0), ("nothing_this_year", 0)]
    assert items[0]["link"] == "/profile#outputs"


def test_admin_suggestions_count_people(as_admin, base, researcher_in):
    switch_on(as_admin, base, roles=["admin"])
    items = {s["code"]: s["count"] for s in as_admin.get("/api/v1/me/suggestions").json()["items"]}
    assert items["people_without_orcid"] == 1 and items["people_nothing_this_year"] == 1
    assert "no_orcid" in items  # the Admin is also a Researcher: their own checks too


def test_tool_list_is_fixed_per_role():
    assert [t["name"] for t in tools_for("member")] == [
        "get_my_profile", "get_my_research_outputs", "get_my_evaluations", "get_my_suggestions"]
    assert len(tools_for("coordinator")) == len(tools_for("admin")) == 6


class Spy(FakeModel):
    """Records what the model is given and asks for every tool, as a model trying to overreach would"""
    seen: dict = {}

    def run(self, *, model, system, messages, tools, run_tool):
        Spy.seen = {"guide": system[1]["text"], "tools": [t["name"] for t in tools], "answers": {}}
        for name in ("get_my_evaluations", "get_people_overview", "get_review_queue"):
            Spy.seen["answers"][name] = run_tool(name, {})
        yield Usage(1, 1)


@pytest.mark.parametrize("role, staff", [("member", False), ("coordinator", True), ("admin", True)])
def test_each_role_gets_its_own_guide_and_tools(as_admin, base, signed_in, db, monkeypatch, role, staff,
                                                researcher_in):
    _, _, physics = researcher_in
    switch_on(as_admin, base, roles=[role])
    if role == "admin":
        client = as_admin
    else:
        roles = ("coordinator", "member") if role == "coordinator" else ("member",)
        person = register(as_admin, base, f"{role}.x@iliauni.edu.ge", roles=roles, department_id=physics,
                          coordinates=physics if role == "coordinator" else None).json()
        client = as_person(signed_in, db, person)
    monkeypatch.setattr(assistant, "chat_model", lambda key, fake: Spy())
    events(ask(client, "What can I do in PEA?"))
    guide, answers = Spy.seen["guide"], Spy.seen["answers"]
    assert "CV builder" in guide and "Evaluation form" in guide and "Settings" in guide  # how PEA works, for all
    assert ('The "Administration" part of the menu' in guide) is staff
    assert ("You have no access to anyone else's evaluation" in guide) is (not staff)
    assert answers["get_my_evaluations"][1] is False
    assert answers["get_people_overview"][1] is (not staff)  # refused to a Researcher even if the model asks
    assert answers["get_review_queue"][1] is (not staff)
    if not staff:
        assert "Lela" not in json.dumps(answers)  # nothing about a colleague reaches a Researcher's EVA


def test_no_tool_gives_statistics_or_other_peoples_scores():
    names = {t["name"] for t in tools_for("admin")}
    assert not any("statistic" in name or "score" in name for name in names)


def test_the_button_asks_for_attention_near_a_deadline(as_admin, base, researcher_in):
    from tests.api.test_sent_evaluations import period, send
    researcher, person, _ = researcher_in
    switch_on(as_admin, base)
    far = period(as_admin, base, name="Far", ends=30)
    assert send(as_admin, base, far["id"], [person["id"]]).status_code == 200
    assert researcher.get("/api/v1/me/assistant").json()["attention"] is None  # a month left: nothing yet
    near = period(as_admin, base, name="Near", ends=3)
    assert send(as_admin, base, near["id"], [person["id"]]).status_code == 200
    me = researcher.get("/api/v1/me/assistant").json()
    assert me["attention"] == "deadline" and 2 <= me["days_left"] <= 4  # Tbilisi's date may be a day off
