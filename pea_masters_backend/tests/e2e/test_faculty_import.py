"""Import from faculty page end to end: a new researcher's made-up page on the fake faculty site
(tests/e2e/fake_clarivate.py) is found by their email, they choose what to add, and only empty parts of the profile
are filled."""

import re
from urllib.parse import unquote

from playwright.sync_api import Page, expect

from tests.e2e import fake_clarivate
from tests.e2e.conftest import APP_URL

WORKS = {"10.5555/pea.e2e.faculty-1": "Wheat landraces of Georgia",
         "10.5555/pea.e2e.faculty-2": "Seed banks in the South Caucasus"}


def crossref(route):
    doi = unquote(route.request.url.split("/works/")[1]).lower()
    if doi not in WORKS:
        return route.fulfill(status=404, body="Resource not found.")
    return route.fulfill(status=200, json={"message": {
        "type": "journal-article", "title": [WORKS[doi]], "author": [{"family": "Faculty", "given": "Nino"}],
        "container-title": ["Genetic Resources"], "issued": {"date-parts": [[2022]]}, "DOI": doi}})


def test_import_from_the_faculty_page(admin_page: Page, organization, google_sign_in, shot):
    # The Admin adds a new researcher with an empty profile
    response = admin_page.request.post(f"{APP_URL}/api/v1/orgs/{organization['org_id']}/people", data={
        "email": "nino.faculty@iliauni.edu.ge", "display_name": "Nino Faculty", "roles": ["member"]})
    assert response.ok, response.text()
    page = google_sign_in("nino.faculty@iliauni.edu.ge", "Nino Faculty")
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://api.crossref.org/**", crossref)
    # An English biography is already there: it must be kept
    response = page.request.put(f"{APP_URL}/api/v1/me/profile", data={"biography": {"en": "<p>My own words.</p>"}})
    assert response.ok, response.text()

    page.goto("/profile")
    page.get_by_role("button", name="Import from faculty page").click()
    sheet = page.get_by_role("dialog")
    expect(sheet.get_by_text("Position on the page: Associate Professor.")).to_be_visible()

    # Only the empty parts are offered; the English biography is shown but can't be ticked
    expect(sheet.get_by_role("checkbox", name=re.compile("Use the photo"))).to_be_checked()
    expect(sheet.locator("img.faculty-import-photo")).to_have_js_property("naturalWidth", 512)
    expect(sheet.get_by_role("checkbox", name=re.compile("^Georgian"))).to_be_checked()
    expect(sheet.get_by_role("checkbox", name=re.compile("^English.*already has a biography"))).to_be_disabled()
    expect(sheet.get_by_role("checkbox", name=re.compile("^Ethnobotany · plant genetics"))).to_be_checked()
    expect(sheet.get_by_role("checkbox", name=re.compile("^Botany · Plant genetics"))).to_be_checked()

    # Publications: one by the DOI in the text, one by Crossref's citation match, one left to add by hand
    expect(sheet.get_by_text("3 publications on your page.")).to_be_visible()
    for title in WORKS.values():
        expect(sheet.get_by_role("checkbox", name=re.compile(title))).to_be_checked()
    sheet.get_by_text("1 couldn't be matched to a DOI").click()
    expect(sheet.get_by_text("Notes on mountain meadows")).to_be_visible()
    shot(page, "faculty-import-sheet")

    sheet.get_by_role("button", name="Add 6 to my profile").click()
    expect(sheet).to_be_hidden()

    # Saved on the server: photo, Georgian biography, interests, courses and the two outputs; English kept as it was
    profile = page.request.get(f"{APP_URL}/api/v1/me/profile").json()
    assert profile["photo_url"]
    assert profile["biography"]["en"] == "<p>My own words.</p>"
    assert "ბოტანიკაში" in profile["biography"]["ka"]
    teaching = page.request.get(f"{APP_URL}/api/v1/me/profile/teaching").json()
    assert teaching["courses"] == ["Botany", "Plant genetics"]
    outputs = page.request.get(f"{APP_URL}/api/v1/me/research-outputs").json()
    assert sorted(o["doi"] for o in outputs) == sorted(WORKS)
    assert {o["source"] for o in outputs} == {"faculty"}
    expect(page.get_by_text("Plant genetics", exact=True).first).to_be_visible()
    expect(page.get_by_text("Unsaved changes")).to_have_count(0)  # what was saved for the person isn't their edit
    shot(page, "faculty-import-done")
    page.locator("#teaching").scroll_into_view_if_needed()
    page.locator("#teaching").screenshot(path="tests/e2e/screenshots/faculty-import-teaching.png")

    # Opening it again offers nothing new
    page.get_by_role("button", name="Import from faculty page").click()
    expect(page.get_by_role("dialog").get_by_text("2 are already on your profile.")).to_be_visible()
    assert any(r.startswith("faculty:search:") for r in fake_clarivate.requests)
    assert errors == []
