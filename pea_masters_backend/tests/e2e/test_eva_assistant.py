"""EVA end to end: an Admin switches EVA on in Settings, the dashboard shows EVA's suggestions, and the chat
window in the corner answers a question. The AI is the stand-in (ASSISTANT_FAKE): nothing is sent to Anthropic."""

import re

from playwright.sync_api import Page, expect

from app.auth.sessions import create_session
from app.db import SessionLocal
from tests.e2e.conftest import APP_URL, session_cookie


def opened(panel):
    """Waits until the chat window has finished opening, expanding or shrinking"""
    panel.evaluate("panel => Promise.all(panel.getAnimations().map(a => a.finished)).then(() => null)")


def test_admin_switches_eva_on_and_asks_a_question(admin_page: Page, shot):
    page = admin_page

    # Off by default: no EVA button
    page.goto("/home")
    expect(page.get_by_role("heading", level=1)).to_be_visible()
    expect(page.get_by_role("button", name="Ask EVA, your assistant")).to_have_count(0)

    # 1. The Admin switches EVA on for Researchers and Admins
    page.goto("/settings/assistant")
    expect(page.get_by_text("Connected to the AI service.")).to_be_visible()
    page.get_by_role("switch", name="Researchers").click()
    page.get_by_role("switch", name="Admins").click()
    page.get_by_label("Questions per person per day").fill("5")
    shot(page, "eva-01-settings")
    page.get_by_role("button", name="Save changes").click()
    expect(page.get_by_text("Changes saved")).to_be_visible()

    # 2. The dashboard welcomes them and lists the fixed checks
    page.goto("/home")
    card = page.locator(".eva-card")
    expect(card.get_by_text("Hi, I'm EVA")).to_be_visible()
    expect(card.get_by_role("button", name="Add your ORCID iD")).to_be_visible()
    shot(page, "eva-02-dashboard")

    # 3. The chat window answers a question, streamed
    page.get_by_role("button", name="Ask EVA, your assistant").click()
    panel = page.get_by_role("dialog")
    expect(panel.get_by_text("5 questions left today")).to_be_visible()
    opened(panel)
    shot(page, "eva-03-panel")
    panel.get_by_role("button", name="How many people have no ORCID iD?").click()
    expect(panel.get_by_text("This is a test answer", exact=False)).to_be_visible()
    expect(panel.get_by_text("4 questions left today")).to_be_visible()
    panel.get_by_label("Ask EVA").fill("And my publications?")
    panel.get_by_label("Ask EVA").press("Enter")
    expect(panel.get_by_text("You asked: “And my publications?”", exact=False)).to_be_visible()
    shot(page, "eva-04-answer")

    # 4. The page stays usable next to the window, and the chat stays open on the next page
    page.get_by_role("button", name="People", exact=True).first.click()
    expect(page).to_have_url(re.compile("/people"))
    expect(panel.get_by_text("You asked: “And my publications?”", exact=False)).to_be_visible()
    page.go_back()

    # 5. Full screen and back; Escape leaves full screen first, then closes
    panel.get_by_label("Ask EVA").fill("Not sent yet")
    panel.get_by_role("button", name="Expand to full screen").click()
    # It grows over several frames instead of jumping
    assert panel.evaluate("panel => panel.getAnimations().some(a => a.transitionProperty === 'width')")
    opened(panel)
    assert panel.bounding_box() == {"x": 0, "y": 0, **page.viewport_size}
    expect(page.locator("#root")).to_have_attribute("inert", "")
    shot(page, "eva-04-full-screen")
    page.keyboard.press("Escape")
    expect(panel.get_by_role("button", name="Expand to full screen")).to_be_visible()
    expect(page.locator("#root")).not_to_have_attribute("inert", "")
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)

    # 6. Closing keeps the conversation and the unsent question; "New chat" forgets them
    launcher = page.get_by_role("button", name="Ask EVA, your assistant")
    expect(launcher).to_be_focused()
    shot(page, "eva-04-corner")
    launcher.click()
    expect(panel.get_by_text("You asked: “And my publications?”", exact=False)).to_be_visible()
    expect(panel.get_by_label("Ask EVA")).to_have_value("Not sent yet")
    panel.get_by_role("button", name="New chat").click()
    expect(panel.get_by_text("Hi, I'm EVA")).to_be_visible()
    panel.get_by_role("button", name="Close").click()
    expect(panel).to_have_count(0)

    # 7. On a phone the window always fills the screen
    desktop = page.viewport_size
    page.set_viewport_size({"width": 390, "height": 800})
    launcher.click()
    opened(panel)
    assert panel.bounding_box() == {"x": 0, "y": 0, "width": 390, "height": 800}
    expect(panel.get_by_role("button", name="Expand to full screen")).to_have_count(0)
    shot(page, "eva-04-phone")
    panel.get_by_role("button", name="Close").click()
    page.set_viewport_size(desktop)

    # 8. "Got it" hides the welcome for good
    card.get_by_role("button", name="Got it").click()
    expect(card.get_by_text("Hi, I'm EVA")).to_have_count(0)
    page.reload()
    expect(page.locator(".eva-card").get_by_role("button", name="Add your ORCID iD")).to_be_visible()
    expect(page.locator(".eva-card").get_by_text("Hi, I'm EVA")).to_have_count(0)

    # 9. In Georgian
    page.get_by_role("group", name="Language").get_by_role("button", name="KA").click()
    expect(page.locator(".eva-card").get_by_role("heading", name="EVA გირჩევთ")).to_be_visible()
    shot(page, "eva-05-dashboard-ka")
    page.get_by_role("button", name="ჰკითხეთ EVA-ს, თქვენს ასისტენტს").click()
    expect(page.get_by_role("dialog").get_by_text("გამარჯობა, მე EVA ვარ")).to_be_visible()
    opened(panel)
    shot(page, "eva-06-panel-ka")
    page.keyboard.press("Escape")
    page.goto("/settings/assistant")
    expect(page.get_by_label("AI მოდელი")).to_be_visible()
    expect(page.get_by_role("button", name="ჰკითხეთ EVA-ს, თქვენს ასისტენტს")).to_be_visible()
    shot(page, "eva-07-settings-ka")


def test_the_eva_button_warns_a_researcher_of_a_near_deadline(admin_page: Page, google_sign_in, organization, shot):
    from datetime import date, timedelta
    org = organization["org_id"]

    def call(method, path, data=None):
        response = admin_page.request.fetch(f"{APP_URL}/api/v1{path}", method=method, data=data)
        assert response.ok, response.text()
        return response.json()

    call("PUT", f"/orgs/{org}/assistant/settings",
         {"roles": ["member"], "daily_limit": 30, "monthly_limit": 3000, "model": "claude-sonnet-5-5"})
    person = call("POST", f"/orgs/{org}/people",
                  {"email": "eka.deadline@iliauni.edu.ge", "display_name": "Eka Deadline", "roles": ["member"]})
    today = date.today()
    period = call("POST", f"/orgs/{org}/evaluation-periods", {
        "name": "Spring check", "starts_on": str(today - timedelta(days=20)), "ends_on": str(today + timedelta(days=3)),
        "publication_from": 2025, "publication_to": 2026})
    call("POST", f"/orgs/{org}/evaluation-periods/{period['id']}/evaluations",
         {"form_id": "isu-self-assessment", "user_ids": [person["id"]]})

    page = google_sign_in("eka.deadline@iliauni.edu.ge", "Eka Deadline")
    page.goto("/home")
    button = page.get_by_role("button", name="Ask EVA, your assistant")
    expect(button).to_have_attribute("aria-label", re.compile(r"days? left"))
    expect(button).to_have_class(re.compile("needs-attention"))
    shot(page, "eva-08-attention")


def test_signing_out_forgets_the_chat(admin_page: Page, organization):
    page = admin_page
    saved = page.request.put(f"{APP_URL}/api/v1/orgs/{organization['org_id']}/assistant/settings", data={
        "roles": ["admin", "member"], "daily_limit": 30, "monthly_limit": 3000, "model": "claude-sonnet-5-5"})
    assert saved.ok, saved.text()
    page.goto("/home")
    page.get_by_role("button", name="Ask EVA, your assistant").click()
    panel = page.get_by_role("dialog")
    panel.get_by_label("Ask EVA").fill("Something private")
    panel.get_by_label("Ask EVA").press("Enter")
    expect(panel.get_by_text("You asked: “Something private”", exact=False)).to_be_visible()

    # Its answer removes the login cookie: wait for it, or it could remove the new one added below
    with page.expect_response("**/api/v1/auth/logout") as signed_out:
        page.get_by_role("button", name="Sign out").first.click()
    signed_out.value.finished()
    expect(page).to_have_url(re.compile("/login"))
    expect(page.get_by_role("dialog")).to_have_count(0)

    # Signed in again in the same tab without a reload (another tab's sign-in tells this one to look again)
    with SessionLocal() as db:
        token, _ = create_session(db, organization["admin_id"], None, None)
        db.commit()
    page.context.add_cookies([session_cookie(token)])
    page.evaluate("new BroadcastChannel('pea.auth').postMessage('signed-in')")
    expect(page).to_have_url(re.compile("/home"))
    page.get_by_role("button", name="Ask EVA, your assistant").click()
    expect(panel.get_by_text("Hi, I'm EVA")).to_be_visible()
    expect(page.get_by_text("Something private")).to_have_count(0)
