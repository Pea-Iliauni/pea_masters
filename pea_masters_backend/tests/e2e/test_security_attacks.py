"""PEA attacked the way a malicious user would try it, on the local copy (never the live site).

The cast, in one faculty with two departments:
- Mallory, a researcher in Red Team: the attacker. She signs in normally and then misuses the app: changes ids in
  addresses, calls the API directly, fakes an Admin role in her browser, types scripts into every field, uploads
  disguised files, and so on.
- Victor, a researcher in Red Team: the victim. His profile is private and his evaluation holds a document.
- Carol coordinates Red Team (so she reviews Mallory and Victor); Dave coordinates Blue Team (so he must not).

Each test says what the attacker tries and what must happen instead. Browser tests share one database and units
can't be deleted, so this file must sort after test_people_page.py (which expects a single faculty).
"""

import re
import secrets
from datetime import date, timedelta

import pytest
from playwright.sync_api import Page, expect
from sqlalchemy import select

from app.auth.sessions import COOKIE_NAME
from app.db import SessionLocal
from app.evaluations import BUILT_IN_FORMS, built_in_structure
from app.models import Evaluation
from tests.e2e.conftest import APP_URL

FACULTY = "Faculty of Attack Studies"
PERIOD = "Annual evaluation (attack tests)"
MALLORY = ("mallory.attacker@iliauni.edu.ge", "Mallory Attacker")
VICTOR = ("victor.victim@iliauni.edu.ge", "Victor Victim")
CAROL = ("carol.redcoord@iliauni.edu.ge", "Carol Redcoord")
DAVE = ("dave.bluecoord@iliauni.edu.ge", "Dave Bluecoord")
SECRET_BIO = "VICTOR-SECRET-BIOGRAPHY"
SECRET_ENTRY = "VICTOR-SECRET-ENTRY"
PDF = b"%PDF-1.7\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n"
ARTICLE = "isu-2-1"

_world: dict = {}


def call(page: Page, method: str, path: str, **kwargs):
    """A request to the API with this browser's own sign-in, the way an attacker would send one from the console"""
    return page.request.fetch(f"{APP_URL}/api/v1{path}", method=method, **kwargs)


def ok(page: Page, method: str, path: str, **kwargs):
    response = call(page, method, path, **kwargs)
    assert response.ok, f"{method} {path}: {response.status} {response.text()}"
    return response.json()


def refused(response, *statuses: int) -> None:
    assert response.status in statuses, f"expected {statuses}, got {response.status}: {response.text()[:300]}"


def give_evaluation(org_id, period_id, user_id, sent_by) -> str:
    """The ISU form for one person, as their coordinator would send it"""
    with SessionLocal() as db:
        existing = db.scalar(select(Evaluation.id).where(Evaluation.user_id == user_id,
                                                         Evaluation.period_id == period_id))
        if existing:
            return str(existing)
        isu = BUILT_IN_FORMS["isu-self-assessment"]
        evaluation = Evaluation(organization_id=org_id, period_id=period_id, user_id=user_id,
                                form_ref="isu-self-assessment", form_name=isu.name.en,
                                form_structure=built_in_structure(isu).model_dump(mode="json"), sent_by=sent_by)
        db.add(evaluation)
        db.commit()
        return str(evaluation.id)


@pytest.fixture
def world(admin_page: Page, organization, google_sign_in) -> dict:
    """Sets the cast up once (the database is shared by the whole run). If that fails, the later tests say so
    instead of failing on the half-made data."""
    if _world.get("failed"):
        pytest.fail("Setting up the cast failed in an earlier test; see that failure")
    if _world:
        return _world
    _world["failed"] = True  # until the end of the setup
    org = organization["org_id"]
    base = f"/orgs/{org}"
    faculty = ok(admin_page, "POST", f"{base}/units", data={"kind": "faculty", "name_en": FACULTY})["id"]

    def department(name):
        return ok(admin_page, "POST", f"{base}/units", data={"kind": "department", "name_en": name,
                                                             "parent_id": faculty})["id"]
    red, blue = department("Red Team"), department("Blue Team")

    def person(who, department, roles=("member",), coordinates=None):
        return ok(admin_page, "POST", f"{base}/people", data={
            "email": who[0], "display_name": who[1], "roles": list(roles), "department_id": department,
            "coordinates_unit_id": coordinates})["id"]

    carol = person(CAROL, red, ("coordinator", "member"), red)
    dave = person(DAVE, blue, ("coordinator", "member"), blue)
    mallory = person(MALLORY, red)
    victor = person(VICTOR, red)

    today = date.today()
    period = ok(admin_page, "POST", f"{base}/evaluation-periods", data={
        "name": PERIOD, "starts_on": str(today - timedelta(days=10)), "ends_on": str(today + timedelta(days=30)),
        "publication_from": 2024, "publication_to": 2026})["id"]
    victor_eval = give_evaluation(org, period, victor, carol)
    mallory_eval = give_evaluation(org, period, mallory, carol)

    # Victor: a private profile with a biography, and a submitted evaluation whose entry holds a document
    page = google_sign_in(*VICTOR)
    ok(page, "PUT", "/me/profile", data={"biography": {"en": f"<p>{SECRET_BIO}</p>"}})
    ok(page, "PUT", "/me/profile/visibility", data={"is_public": False})
    award = ok(page, "POST", "/me/profile/entries", data={"section": "awards", "values": {
        "title": "Victor's private award", "body": "GNSF", "date": "2024-05-01"}})["id"]
    document = ok(page, "POST", "/me/documents",
                  multipart={"file": {"name": "proof.pdf", "mimeType": "application/pdf", "buffer": PDF}})["id"]
    entry = ok(page, "POST", f"/me/evaluations/{victor_eval}/entries", data={
        "item_id": ARTICLE, "description": SECRET_ENTRY, "file_ids": [document]})["id"]
    ok(page, "POST", f"/me/evaluations/{victor_eval}/submit", data={"confirm": True})

    _world.update(failed=False, org=org, red=red, blue=blue, carol=carol, dave=dave, mallory=mallory, victor=victor,
                  period=period, victor_eval=victor_eval, mallory_eval=mallory_eval, victor_award=award,
                  victor_document=document, victor_entry=entry)
    return _world


# ---------- 1. Changing ids in the address ----------

def test_changing_ids_in_the_address_shows_nothing_of_someone_else(world, google_sign_in):
    """Mallory copies Victor's ids (from the People page, or by guessing) into addresses and API calls"""
    page = google_sign_in(*MALLORY)
    org, victor_eval = world["org"], world["victor_eval"]

    # The review page of Victor's form: researchers are sent home from staff pages, and the API refuses
    page.goto(f"/admin/evaluations/{victor_eval}?org={org}")
    page.wait_for_url(f"{APP_URL}/home")
    refused(call(page, "GET", f"/orgs/{org}/evaluations/{victor_eval}"), 403, 404)
    # Her own-form endpoints don't open his form either
    refused(call(page, "GET", f"/me/evaluations/{victor_eval}"), 403, 404)
    # His uploaded document: "not found", as if it didn't exist
    refused(call(page, "GET", f"/files/{world['victor_document']}"), 404)

    # His private profile shows his name and department, never his biography
    page.goto(f"/people/{world['victor']}")
    expect(page.get_by_text("Victor Victim").first).to_be_visible()
    expect(page.get_by_text(SECRET_BIO)).to_have_count(0)
    profile = call(page, "GET", f"/orgs/{org}/people/{world['victor']}/profile")
    assert SECRET_BIO not in profile.text()

    # Changing or deleting his things with her own sign-in
    refused(call(page, "PUT", f"/me/evaluations/{victor_eval}/entries/{world['victor_entry']}",
                 data={"item_id": ARTICLE, "description": "defaced"}), 403, 404)
    refused(call(page, "PUT", f"/me/profile/entries/{world['victor_award']}",
                 data={"values": {"title": "defaced", "body": "x", "date": "2024-01-01"}}), 403, 404)
    refused(call(page, "DELETE", f"/me/profile/entries/{world['victor_award']}"), 403, 404)
    refused(call(page, "POST", f"/me/evaluations/{victor_eval}/reopen"), 403, 404)

    # Nothing of his changed
    victor = google_sign_in(*VICTOR)
    form = ok(victor, "GET", f"/me/evaluations/{victor_eval}")
    assert SECRET_ENTRY in str(form) and "defaced" not in str(form)
    entries = ok(victor, "GET", "/me/profile/entries")
    assert "Victor's private award" in str(entries)


# ---------- 2. Making yourself an Admin ----------

def test_a_researcher_cannot_make_themselves_an_admin(world, google_sign_in):
    page = google_sign_in(*MALLORY)
    org, mallory = world["org"], world["mallory"]

    refused(call(page, "PUT", f"/orgs/{org}/people/{mallory}/roles", data={"roles": ["admin", "member"]}), 403)
    refused(call(page, "PUT", f"/orgs/{org}/people/{mallory}/roles",
                 data={"roles": ["coordinator", "member"], "coordinates_unit_id": world["red"]}), 403)
    refused(call(page, "PATCH", f"/orgs/{org}/people/{mallory}", data={"display_name": "Mallory Admin"}), 403)
    refused(call(page, "POST", f"/orgs/{org}/people/import", data={"save": True, "rows": [
        {"email": MALLORY[0], "display_name": MALLORY[1], "roles": ["admin", "member"]}]}), 403)
    refused(call(page, "POST", f"/orgs/{org}/people", data={
        "email": "mallory.sockpuppet@iliauni.edu.ge", "display_name": "Sock Puppet", "roles": ["admin"]}), 403)

    # Extra fields slipped into her own profile update are ignored
    call(page, "PUT", "/me/profile", data={"biography": {"en": "<p>hi</p>"}, "roles": ["admin"], "is_root": True,
                                         "user_id": world["victor"]})
    me = ok(page, "GET", "/auth/me")
    assert not me["is_root"]
    assert [org_["roles"] for org_ in me["organizations"]] == [["member"]]
    assert SECRET_BIO in str(ok(google_sign_in(*VICTOR), "GET", "/me/profile"))  # Victor's biography untouched


def test_faking_an_admin_role_in_the_browser_only_changes_the_menu(world, google_sign_in):
    """Mallory rewrites the app's "who am I" answer in her browser so it says Admin. The menu believes it; the
    server doesn't, so the staff pages show no one's data."""
    page = google_sign_in(*MALLORY)

    def lie(route):
        answer = route.fetch().json()
        for org in answer["organizations"]:
            org["roles"] = ["admin", "coordinator", "member"]
        route.fulfill(json=answer)
    page.route("**/api/v1/auth/me", lie)

    refusals: list[str] = []
    page.on("response", lambda r: refusals.append(r.url) if r.status in (401, 403) and "/api/" in r.url else None)
    page.goto("/home")
    expect(page.locator(".dashboard-sidebar").get_by_text("Administration")).to_be_visible()  # the menu is fooled

    page.goto(f"/admin/evaluations/{world['victor_eval']}?org={world['org']}")
    page.wait_for_load_state("networkidle")
    expect(page.get_by_text(SECRET_ENTRY)).to_have_count(0)
    page.goto("/admin/evaluations")
    page.wait_for_load_state("networkidle")
    expect(page.get_by_text("Victor Victim")).to_have_count(0)
    assert refusals, "the server should have refused the staff requests"


# ---------- 3. A coordinator reaching another department ----------

def test_a_coordinator_cannot_review_another_department(world, google_sign_in):
    """Dave coordinates Blue Team and tries Victor's form (Red Team) by its id"""
    page = google_sign_in(*DAVE)
    org, victor_eval, entry = world["org"], world["victor_eval"], world["victor_entry"]

    refused(call(page, "GET", f"/orgs/{org}/evaluations/{victor_eval}"), 403, 404)
    refused(call(page, "PUT", f"/orgs/{org}/evaluations/{victor_eval}/entries/{entry}/review",
                 data={"decision": "rejected", "comment": "no"}), 403, 404)
    refused(call(page, "POST", f"/orgs/{org}/evaluations/{victor_eval}/review",
                 data={"decision": "approved", "comment": None}), 403, 404)
    refused(call(page, "PUT", f"/orgs/{org}/evaluations/{victor_eval}/deadline",
                 data={"ends_on": str(date.today() + timedelta(days=365)), "reason": "favour"}), 403, 404)
    refused(call(page, "GET", f"/files/{world['victor_document']}"), 404)

    page.goto(f"/admin/evaluations/{victor_eval}?org={org}")
    page.wait_for_load_state("networkidle")
    expect(page.get_by_text(SECRET_ENTRY)).to_have_count(0)

    # Carol, who does coordinate Red Team, can open it: the refusals above are about reach, not a broken page
    assert SECRET_ENTRY in str(ok(google_sign_in(*CAROL), "GET", f"/orgs/{org}/evaluations/{victor_eval}"))


def test_a_researcher_cannot_approve_their_own_form(world, google_sign_in):
    page = google_sign_in(*MALLORY)
    org, own = world["org"], world["mallory_eval"]
    entry = ok(page, "POST", f"/me/evaluations/{own}/entries", data={
        "item_id": ARTICLE, "description": "My own article"})["id"]
    refused(call(page, "PUT", f"/orgs/{org}/evaluations/{own}/entries/{entry}/review",
                 data={"decision": "approved", "comment": None}), 403, 404)
    refused(call(page, "POST", f"/orgs/{org}/evaluations/{own}/review",
                 data={"decision": "approved", "comment": None}), 403, 404)
    refused(call(page, "PUT", f"/orgs/{org}/evaluations/{own}/deadline",
                 data={"ends_on": str(date.today() + timedelta(days=365)), "reason": "more time"}), 403, 404)
    assert ok(page, "GET", f"/me/evaluations/{own}")["review_state"] is None


# ---------- 4. Scripts typed into fields ----------

def payload(field: str) -> str:
    return (f'<img src=x onerror="window.__pwned=\'{field}\'"><script>window.__pwned="{field}"</script>'
            f'<svg onload="window.__pwned=\'{field}\'"></svg><b>PWN-{field}</b>')


def nothing_ran(page: Page, dialogs: list[str]) -> None:
    page.wait_for_timeout(300)
    assert page.evaluate("() => window.__pwned ?? null") is None, "an injected script ran"
    assert page.locator("[onerror], [onload]").count() == 0, "an injected event handler reached the page"
    assert dialogs == [], f"a dialog opened: {dialogs}"


def test_the_script_detector_catches_a_script_that_runs(admin_page: Page):
    """Control for the test below: a payload that does reach the page as HTML is caught"""
    page = admin_page
    page.goto("/home")
    page.evaluate("html => document.body.insertAdjacentHTML('beforeend', html)", payload("control"))
    with pytest.raises(AssertionError, match="injected"):
        nothing_ran(page, [])


def test_scripts_typed_into_fields_never_run(world, google_sign_in):
    """Mallory puts script payloads in every field she can write; she, her coordinator and the Admin then open every
    page that shows them"""
    page = google_sign_in(*MALLORY)
    org, own = world["org"], world["mallory_eval"]
    ok(page, "PUT", "/me/profile", data={"biography": {"en": payload("bio")}})
    ok(page, "PUT", "/me/profile/visibility", data={"is_public": True})
    ok(page, "POST", "/me/profile/entries", data={"section": "awards", "values": {
        "title": payload("award"), "body": payload("award-body"), "date": "2024-01-01"}})
    ok(page, "POST", "/me/research-outputs", data={"kind": "publication", "subtype": "Journal article",
                                                    "title": payload("output"), "year": 2025,
                                                    "venue": payload("venue")})
    ok(page, "POST", f"/me/evaluations/{own}/entries", data={
        "item_id": ARTICLE, "description": payload("entry"), "detail": payload("detail")})
    ok(page, "POST", f"/me/evaluations/{own}/submit", data={"confirm": True})

    def visit(viewer: Page, path: str, marker: str | None):
        dialogs: list[str] = []
        viewer.on("dialog", lambda dialog: (dialogs.append(dialog.message), dialog.dismiss()))
        viewer.goto(path)
        if marker:  # the payload is on the page, shown as text
            expect(viewer.get_by_text(re.compile(f"PWN-{marker}")).first).to_be_visible()
        else:
            viewer.wait_for_load_state("networkidle")
        nothing_ran(viewer, dialogs)

    visit(page, "/profile", "bio")
    visit(page, "/profile", "award")
    visit(page, "/profile#outputs", "output")
    visit(page, "/evaluation-form", None)  # submitted: the entries are shown to her coordinator, below
    page.goto("/profile")
    page.get_by_role("region", name="Your details").get_by_role("button", name="Preview public profile").click()
    expect(page.get_by_role("dialog").get_by_text(re.compile("PWN-bio")).first).to_be_visible()
    nothing_ran(page, [])
    visit(page, "/cv-builder", None)
    assert "PWN-output" in page.content()  # her publication is on the CV, as text

    carol = google_sign_in(*CAROL)
    visit(carol, f"/people/{world['mallory']}", "bio")
    visit(carol, f"/admin/evaluations/{own}?org={org}", "entry")


def test_links_cannot_run_javascript(world, google_sign_in):
    page = google_sign_in(*MALLORY)
    for url in ["javascript:window.__pwned=1", "JaVaScRiPt:window.__pwned=1", " javascript:alert(1)",
                "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)"]:
        refused(call(page, "POST", "/me/profile/entries", data={"section": "videos", "values": {
            "title": "Lecture", "url": url}}), 422)
        refused(call(page, "POST", "/me/research-outputs", data={"kind": "publication", "subtype": "Journal article",
                                                                 "title": f"Linked {url}", "url": url}), 422)
    page.goto("/profile")
    expect(page.locator("h1")).to_be_visible()
    assert page.locator("a[href^='javascript:' i], a[href^='data:' i]").count() == 0


# ---------- 5. Disguised uploads ----------

def test_disguised_and_oversized_uploads_are_refused(world, google_sign_in):
    page = google_sign_in(*MALLORY)

    def upload(name: str, mime: str, data: bytes):
        return call(page, "POST", "/me/documents", multipart={"file": {"name": name, "mimeType": mime, "buffer": data}})

    # A web page, a program and a script, each named and labelled as a PDF
    refused(upload("invoice.pdf", "application/pdf", b"<html><script>alert(1)</script></html>"), 422)
    refused(upload("cv.pdf", "application/pdf", b"MZ\x90\x00\x03\x00\x00\x00\x04\x00"), 422)
    refused(upload("cv.script.pdf", "application/pdf", b"#!/bin/sh\nrm -rf /\n"), 422)
    # An SVG with a script, as a profile photo
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>'
    refused(call(page, "PUT", "/me/profile/photo",
                 multipart={"photo": {"name": "me.png", "mimeType": "image/png", "buffer": svg}}), 422)
    # More than 10 MB
    refused(upload("huge.pdf", "application/pdf", PDF + b"0" * (11 * 1024 * 1024)), 413)

    # A real PDF with HTML inside is accepted (it is a PDF), but it's only ever served as a PDF, never as a page
    stored = upload("../../../etc/passwd.pdf", "application/pdf",
                    b"%PDF-1.7\n<html><script>window.__pwned=1</script></html>\n%%EOF\n")
    assert stored.status == 201, stored.text()
    document = stored.json()
    assert "/" not in document["name"]  # a name, never a path
    served = call(page, "GET", f"/files/{document['id']}")
    assert served.headers["content-type"] == "application/pdf"
    assert served.headers["x-content-type-options"] == "nosniff"


# ---------- 6. Forged requests from another website ----------

def test_a_page_on_another_site_cannot_act_for_a_signed_in_person(world, google_sign_in):
    """Victor, signed in to PEA, opens a page on an attacker's site. The page tries to reopen his submitted
    evaluation and make his profile public, by a hidden form and by script. Browsers don't send PEA's cookie with
    those requests (SameSite=Lax), and PEA refuses data changes that come from other sites anyway (app/security.py)."""
    page = google_sign_in(*VICTOR)
    victor_eval = world["victor_eval"]
    evil = f"""<!doctype html><title>Win a prize</title>
<form id="forged" method="POST" action="{APP_URL}/api/v1/me/evaluations/{victor_eval}/reopen"></form>
<script>
  fetch("{APP_URL}/api/v1/me/profile/visibility", {{method: "PUT", credentials: "include",
    headers: {{"Content-Type": "application/json"}}, body: JSON.stringify({{is_public: true}})}}).catch(() => {{}})
  fetch("{APP_URL}/api/v1/me/evaluations/{victor_eval}/reopen", {{method: "POST", credentials: "include",
    mode: "no-cors"}}).catch(() => {{}})
  setTimeout(() => document.getElementById("forged").submit(), 300)
</script>"""
    page.context.route("http://prizes.example/**", lambda route: route.fulfill(content_type="text/html", body=evil))
    answers: list[tuple[str, int]] = []  # PEA's answers to the attacker's requests: proof they were sent, and refused
    page.on("response", lambda r: answers.append((r.request.method, r.status)) if "/reopen" in r.url else None)
    page.goto("http://prizes.example/")
    page.wait_for_url(re.compile(re.escape(APP_URL)))  # the hidden form sent the browser to PEA's API
    page.wait_for_timeout(500)
    assert answers, "the forged requests never reached PEA, so this test proves nothing"
    assert all(status in (401, 403) for _, status in answers), answers

    assert ok(page, "GET", f"/me/evaluations/{victor_eval}")["state"] == "submitted"
    assert ok(page, "GET", "/me/profile")["is_public"] is False


# ---------- 7. Stolen, guessed or old sessions ----------

def test_made_up_and_signed_out_sessions_get_nothing(world, google_sign_in, browser):
    # A made-up session cookie
    context = browser.new_context(base_url=APP_URL)
    context.add_cookies([{"name": COOKIE_NAME, "value": secrets.token_urlsafe(32), "url": APP_URL}])
    stranger = context.new_page()
    refused(call(stranger, "GET", "/auth/me"), 401)
    stranger.goto("/home")
    stranger.wait_for_url(f"{APP_URL}/login**")

    # A real session copied before its owner signed out
    page = google_sign_in(*MALLORY)
    copied = next(cookie["value"] for cookie in page.context.cookies() if cookie["name"] == COOKIE_NAME)
    ok(page, "GET", "/auth/me")
    call(page, "POST", "/auth/logout")
    context.clear_cookies()
    context.add_cookies([{"name": COOKIE_NAME, "value": copied, "url": APP_URL}])
    refused(call(stranger, "GET", "/auth/me"), 401)
    refused(call(stranger, "GET", f"/me/evaluations/{world['mallory_eval']}"), 401)
    context.close()


# ---------- 8. Absurd values ----------

def test_absurd_values_are_refused(world, google_sign_in, admin_page: Page):
    """Negative or enormous numbers, huge texts, impossible dates, unknown items, SQL in a search box"""
    page = google_sign_in(*MALLORY)
    own = world["mallory_eval"]
    call(page, "POST", f"/me/evaluations/{own}/reopen")  # editable again if an earlier test submitted it
    teaching = "isu-1-1"  # an item whose entries state their own points
    for points in (-1, -1000, 10_001, 1e308):
        refused(call(page, "POST", f"/me/evaluations/{own}/entries", data={
            "item_id": teaching, "description": "Semester", "points": points}), 422)
    refused(call(page, "POST", f"/me/evaluations/{own}/entries", data={
        "item_id": "isu-9-99", "description": "Made-up item"}), 404, 422)
    refused(call(page, "POST", f"/me/evaluations/{own}/entries", data={
        "item_id": ARTICLE, "description": "x" * 1_000_000}), 413, 422)
    refused(call(page, "POST", f"/me/evaluations/{own}/entries", data={
        "item_id": ARTICLE, "description": "Too many documents", "file_ids": [world["victor_document"]] * 11}), 422)
    refused(call(page, "PUT", "/me/profile", data={"biography": {"en": "x" * 2_000_000}}), 413, 422)
    for year in (-1, 0, 1899, 2101, 99999):
        refused(call(page, "POST", "/me/research-outputs", data={"kind": "publication", "subtype": "Journal article",
                                                                 "title": f"Year {year}", "year": year}), 422)

    # An Admin can't make an evaluation period that ends before it starts, or covers impossible years
    org = world["org"]
    today = date.today()
    refused(call(admin_page, "POST", f"/orgs/{org}/evaluation-periods", data={
        "name": "Backwards", "starts_on": str(today), "ends_on": str(today - timedelta(days=1)),
        "publication_from": 2024, "publication_to": 2025}), 422)
    refused(call(admin_page, "POST", f"/orgs/{org}/evaluation-periods", data={
        "name": "Impossible years", "starts_on": str(today), "ends_on": str(today + timedelta(days=1)),
        "publication_from": 2025, "publication_to": 2024}), 422)
    refused(call(admin_page, "POST", f"/orgs/{org}/people/import", data={"save": True, "rows": []}), 422)

    # SQL typed into the People search is just text: no error, no extra people
    for query in ["' OR '1'='1", "'; DROP TABLE users; --", "%' --", "\\"]:
        response = call(admin_page, "GET", f"/orgs/{org}/people", params={"q": query})
        assert response.ok, response.text()
        assert response.json()["people"] == [], query
