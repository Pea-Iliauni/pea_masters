"""Settings > Customization > University colours: each university's theme reaches the real page and keeps text
readable (src/lib/themes.ts; the contrast maths is in the frontend's tests/themes.test.ts)."""

from playwright.sync_api import Page, expect

from .test_custom_palette import readable, theme_of


def card(page: Page, theme: str):
    return page.locator("label.theme-option", has=page.locator(f"input[value='{theme}']"))


UNIVERSITIES = ["tsu", "gtu", "tsmu", "atsu", "bsu", "kiu", "ssu", "gsu", "tesau", "sjsu"]


def test_university_themes_are_listed_and_readable(admin_page: Page, shot):
    page = admin_page
    page.goto("/settings/customization")
    expect(page.get_by_role("heading", name="University colours")).to_be_visible()
    group = page.get_by_role("group", name="University colours")
    expect(group.get_by_role("radio")).to_have_count(len(UNIVERSITIES))
    group.scroll_into_view_if_needed()
    group.screenshot(path="tests/e2e/screenshots/university-themes.png")

    for theme in UNIVERSITIES:
        card(page, theme).click()
        expect(card(page, theme).get_by_role("radio")).to_be_checked()
        assert theme_of(page) == (theme, "light")
        for selector in ["h1", ".settings-card-intro", ".settings-nav [aria-current='page']", ".theme-option small"]:
            readable(page, selector)

    # Kept after saving, and shown across the workspace
    card(page, "tsu").click()
    page.get_by_role("button", name="Save changes").click()
    expect(page.get_by_role("button", name="Save changes")).to_be_disabled()
    page.goto("/home")
    expect(page.locator("h1")).to_be_visible()
    assert theme_of(page) == ("tsu", "light")
    readable(page, "h1")
    shot(page, "university-theme-tsu-home")
