"""EVA end to end: an Admin switches EVA on in Settings, the dashboard shows EVA's suggestions, and the side panel
answers a question. The AI is the stand-in (ASSISTANT_FAKE): nothing is sent to Anthropic."""

import re

import pytest
from playwright.sync_api import Page, expect

from tests.e2e.conftest import APP_URL


@pytest.fixture(autouse=True)
def eva_off_afterwards(admin_page: Page, organization):
    """The organization is shared by all browser tests: afterwards EVA is off again and this file's period is gone"""
    yield
    org = organization["org_id"]
    response = admin_page.request.put(f"{APP_URL}/api/v1/orgs/{org}/assistant/settings", data={
        "roles": [], "daily_limit": 30, "monthly_limit": 3000, "model": "claude-sonnet-5-5"})
    assert response.ok, response.text()
    for period in admin_page.request.get(f"{APP_URL}/api/v1/orgs/{org}/evaluation-periods").json():
        if period["name"] == "Spring check":
            admin_page.request.delete(f"{APP_URL}/api/v1/orgs/{org}/evaluation-periods/{period['id']}")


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

    # 3. The side panel answers a question, streamed
    page.get_by_role("button", name="Ask EVA, your assistant").click()
    panel = page.get_by_role("dialog")
    expect(panel.get_by_text("5 questions left today")).to_be_visible()
    shot(page, "eva-03-panel")
    panel.get_by_role("button", name="How many people have no ORCID iD?").click()
    expect(panel.get_by_text("This is a test answer", exact=False)).to_be_visible()
    expect(panel.get_by_text("4 questions left today")).to_be_visible()
    panel.get_by_label("Ask EVA").fill("And my publications?")
    panel.get_by_label("Ask EVA").press("Enter")
    expect(panel.get_by_text("You asked: “And my publications?”", exact=False)).to_be_visible()
    shot(page, "eva-04-answer")

    # 4. Closing the panel forgets the conversation
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Ask EVA, your assistant").click()
    expect(page.get_by_role("dialog").get_by_text("Hi, I'm EVA")).to_be_visible()

    # 5. "Got it" hides the welcome for good
    page.keyboard.press("Escape")
    card.get_by_role("button", name="Got it").click()
    expect(card.get_by_text("Hi, I'm EVA")).to_have_count(0)
    page.reload()
    expect(page.locator(".eva-card").get_by_role("button", name="Add your ORCID iD")).to_be_visible()
    expect(page.locator(".eva-card").get_by_text("Hi, I'm EVA")).to_have_count(0)

    # 6. In Georgian
    page.get_by_role("group", name="Language").get_by_role("button", name="KA").click()
    expect(page.locator(".eva-card").get_by_role("heading", name="EVA გირჩევთ")).to_be_visible()
    shot(page, "eva-05-dashboard-ka")
    page.get_by_role("button", name="EVA — ჰკითხეთ თქვენს ასისტენტს").click()
    expect(page.get_by_role("dialog").get_by_text("გამარჯობა, მე EVA ვარ")).to_be_visible()
    shot(page, "eva-06-panel-ka")
    page.keyboard.press("Escape")
    page.goto("/settings/assistant")
    expect(page.get_by_label("AI მოდელი")).to_be_visible()
    expect(page.get_by_role("button", name="EVA — ჰკითხეთ თქვენს ასისტენტს")).to_be_visible()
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
