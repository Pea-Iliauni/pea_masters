"""The site in Georgian: chosen with the switch on any page and kept for the next visit. The Georgian pages fit the
screen and pass the accessibility checker. (Every text having Georgian: pea_masters_frontend/tests/i18n.test.ts.)"""

import re

from playwright.sync_api import Page, expect

from tests.e2e.conftest import APP_URL, FRONTEND

AXE = "node_modules/axe-core/axe.min.js"


def accessible(page: Page) -> None:
    page.add_script_tag(path=FRONTEND / AXE)
    # Colours are measured as they are: a panel still fading in looks too pale
    page.evaluate("() => Promise.allSettled(document.getAnimations()"
                  ".filter(a => a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished))")
    found = page.evaluate("async () => (await axe.run()).violations.filter(v => ['serious', 'critical']"
                          ".includes(v.impact)).map(v => `${v.id}: ${v.nodes[0].html}`)")
    assert found == []


def fits(page: Page) -> None:
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "the page scrolls sideways"


def test_sign_in_page_in_georgian(browser, servers, shot):
    context = browser.new_context(base_url=APP_URL, viewport={"width": 1400, "height": 900})
    page = context.new_page()
    page.goto("/login")
    expect(page.get_by_role("heading", name="Sign in")).to_be_visible()
    page.get_by_role("button", name="KA").click()
    expect(page.get_by_role("heading", name="შესვლა")).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", "ka")
    expect(page).to_have_title("პერსონალის შეფასება")
    page.goto("/login?error=not_registered")  # kept
    expect(page.get_by_role("alert")).to_contain_text("ანგარიში რეგისტრირებული არ არის")
    accessible(page)
    shot(page, "georgian-01-sign-in")
    page.set_viewport_size({"width": 360, "height": 740})
    fits(page)
    shot(page, "georgian-02-sign-in-phone")
    page.get_by_role("button", name="EN").click()
    expect(page.get_by_role("heading", name="Sign in")).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", "en")
    context.close()


def test_dashboard_in_georgian(admin_page: Page, shot):
    page = admin_page
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("/home")
    page.get_by_role("button", name="KA").click()
    expect(page.get_by_role("heading", level=1)).to_contain_text("მშვიდობისა")
    page.get_by_role("button", name="შეფასების ფორმები").wait_for()
    expect(page.locator(".dashboard-sidebar")).not_to_contain_text(re.compile("Dashboard|Settings|People"))
    expect(page.locator(".dashboard-content")).not_to_contain_text(re.compile("Needs your|Quick actions|Evaluation "))
    accessible(page)
    shot(page, "georgian-03-dashboard")
    page.get_by_role("button", name=re.compile("^შეტყობინებები")).click()
    expect(page.get_by_role("dialog", name="შეტყობინებები")).to_be_visible()
    accessible(page)
    shot(page, "georgian-04-notifications")
    page.keyboard.press("Escape")
    page.reload()
    expect(page.get_by_role("heading", level=1)).to_contain_text("მშვიდობისა")
    for width in (1100, 360):
        page.set_viewport_size({"width": width, "height": 800})
        fits(page)
    shot(page, "georgian-05-dashboard-phone")
    page.get_by_role("button", name="EN").click()
    expect(page.get_by_role("heading", level=1)).to_contain_text("Good")
    assert not errors, errors


def test_profile_in_georgian(admin_page: Page, shot):
    page = admin_page
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("/profile")
    page.get_by_role("button", name="KA").click()
    expect(page.get_by_role("heading", name="ზოგადი ინფორმაცია")).to_be_visible()
    expect(page.locator(".dashboard-content")).not_to_contain_text(re.compile("Research |Teaching|Biography|Save|Add "))
    # What's chosen is shown in Georgian and kept in English
    page.locator(".add-chip", has_text="ჯილდოები").click()
    form = page.locator(".profile-entry-editor")
    form.get_by_role("button", name="ჩანაწერის შენახვა").click()
    expect(form.get_by_text("შეავსეთ ველი „ჯილდოს სახელწოდება“.")).to_be_visible()
    form.get_by_label("ჯილდოს სახელწოდება").fill("Georgian test award")
    form.get_by_label("ჯილდოს გამცემი").fill("Academy")
    form.get_by_label("ქვეყანა").select_option(label="საქართველო")
    form.get_by_label("მიღების თარიღი").fill("2025-05-20")
    accessible(page)
    shot(page, "georgian-06-profile-form")
    form.get_by_role("button", name="ჩანაწერის შენახვა").click()
    card = page.locator(".entry-card", has_text="Georgian test award")
    expect(card).to_contain_text("20 მაი 2025")
    awards = page.request.get("/api/v1/me/profile/entries").json()["awards"]
    assert awards[0]["values"]["country"] == "Georgia"
    for width in (1100, 360):
        page.set_viewport_size({"width": width, "height": 800})
        fits(page)
    shot(page, "georgian-07-profile-phone")
    page.set_viewport_size({"width": 1400, "height": 900})
    card.get_by_role("button", name="წაშლა: Georgian test award").click()
    page.get_by_role("alertdialog").get_by_role("button", name="წაშლა").click()
    expect(card).to_have_count(0)
    page.get_by_role("button", name="EN").click()
    assert not errors, errors


def test_cv_settings_and_privacy_in_georgian(admin_page: Page, shot):
    page = admin_page
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    # CV builder: the page is in Georgian, the CV itself stays in English
    page.goto("/cv-builder")
    page.get_by_role("button", name="KA").click()
    expect(page.get_by_role("heading", level=1, name=re.compile("CV-ის შედგენა"))).to_be_visible()
    expect(page.locator(".cv-paper")).to_have_attribute("lang", "en")
    expect(page.locator(".cv-editor")).not_to_contain_text(re.compile("Research |Your |Show|Add "))
    accessible(page)
    page.get_by_role("tab", name="მოხსენებები").click()
    page.get_by_role("button", name="დამატება").click()
    form = page.get_by_role("dialog")
    form.get_by_label("მოხსენების სათაური").fill("Georgian test talk")
    form.get_by_label("ტიპი").select_option(label="პლენარული მოხსენება")
    form.get_by_label("თვე").fill("2024-7")
    form.get_by_label("ღონისძიება").fill("Conference")
    form.get_by_role("button", name="დამატება").click()
    expect(form.get_by_text("მიუთითეთ წელი და თვე, მაგ. 2024-07.")).to_be_visible()
    form.get_by_label("თვე").fill("2024-07")
    form.get_by_role("button", name="დამატება").click()
    row = page.locator(".cv-talks-table tbody tr")
    expect(row).to_contain_text("ივლ. 2024")
    expect(row).to_contain_text("პლენარული მოხსენება")
    expect(page.locator(".cv-paper")).to_contain_text("Keynote")
    for tab in ("პროფილი და ბმულები", "კვლევის შედეგები", "სექციები და იერსახე"):
        page.set_viewport_size({"width": 1400, "height": 900})
        page.get_by_role("tab", name=tab).click()
        accessible(page)
        for width in (1100, 360):
            page.set_viewport_size({"width": width, "height": 800})
            fits(page)
    shot(page, "georgian-08-cv-phone")
    page.set_viewport_size({"width": 1400, "height": 900})
    # Leaving with changes that aren't saved
    page.get_by_role("button", name="პარამეტრები").first.click()
    ask = page.get_by_role("alertdialog")
    expect(ask).to_contain_text("გსურთ გასვლა შენახვის გარეშე?")
    ask.get_by_role("button", name="შენახვის გარეშე გასვლა").click()

    expect(page.get_by_role("heading", level=1, name="პარამეტრები")).to_be_visible()
    for section in ("account", "security", "notifications", "language", "customization", "privacy", "data"):
        page.set_viewport_size({"width": 1400, "height": 900})
        page.goto(f"/settings/{section}")
        expect(page.get_by_role("heading", level=1, name="პარამეტრები")).to_be_visible()
        expect(page.locator(".settings-panels")).not_to_contain_text(re.compile("Your |Show|Account|colour|The "))
        accessible(page)
        for width in (1100, 360):
            page.set_viewport_size({"width": width, "height": 800})
            fits(page)
    page.set_viewport_size({"width": 1400, "height": 900})
    page.goto("/settings/customization")
    page.get_by_role("button", name="პალიტრის შექმნა").click()
    expect(page.locator(".palette-editor")).not_to_contain_text(re.compile("colour|Name|text|Save"))
    accessible(page)
    shot(page, "georgian-09-palette")

    # The public Privacy page has its own switch
    page.goto("/privacy")
    expect(page.get_by_role("heading", level=1, name="კონფიდენციალურობა")).to_be_visible()
    accessible(page)
    page.set_viewport_size({"width": 360, "height": 800})
    fits(page)
    shot(page, "georgian-10-privacy-phone")
    page.get_by_role("button", name="EN").click()
    expect(page.get_by_role("heading", level=1, name="Privacy")).to_be_visible()
    assert not errors, errors
