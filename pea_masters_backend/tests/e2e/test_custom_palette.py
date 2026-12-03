"""Settings > Customization > Your palettes: a person makes a palette from two or three colours, PEA keeps every
text and button readable (src/lib/palette.ts, whose unit tests check the maths on thousands of palettes), and the
palette is kept in this browser only.

These tests check the part the unit tests can't: that the colours reach the real page. The contrast of real
elements is measured in the browser, on the colours it actually draws.
"""

import json
import re

from playwright.sync_api import Page, expect

# Contrast of an element's text against the first opaque background behind it, using the colours the browser
# draws (a canvas turns any CSS colour, color-mix() included, into RGB)
CONTRAST = """element => {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 1
  const context = canvas.getContext("2d", { willReadFrequently: true })
  const rgba = css => {
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = "#000"
    context.fillStyle = css
    context.fillRect(0, 0, 1, 1)
    return Array.from(context.getImageData(0, 0, 1, 1).data)
  }
  const transparent = css => css === "transparent" || /rgba\\(.*,\\s*0\\)$/.test(css)
  let behind = element
  while (behind && transparent(getComputedStyle(behind).backgroundColor)) behind = behind.parentElement
  const luminance = ([r, g, b]) => [r, g, b].map(c => c / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
  const a = luminance(rgba(getComputedStyle(element).color))
  const b = luminance(rgba(behind ? getComputedStyle(behind).backgroundColor : "#fff"))
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}"""


def readable(page: Page, selector: str, needed: float = 4.5) -> None:
    elements = page.locator(selector)
    expect(elements.first).to_be_attached()
    for index in range(elements.count()):
        ratio = elements.nth(index).evaluate(CONTRAST)
        assert ratio >= needed, f"{selector} #{index}: contrast {ratio:.2f} is below {needed}"


def theme_of(page: Page) -> tuple[str | None, str | None]:
    root = "document.documentElement.dataset"
    return tuple(page.evaluate(f"() => [{root}.theme ?? null, {root}.themeMode ?? null]"))


def start_palette(page: Page, name: str) -> None:
    page.goto("/settings/customization")
    page.get_by_role("button", name="Create palette").click()
    page.get_by_label("Name", exact=True).fill(name)


def all_checks_pass(page: Page) -> None:
    expect(page.locator(".palette-checks li")).to_have_count(8)
    expect(page.locator(".palette-check-bad")).to_have_count(0)


def test_neon_colours_become_a_readable_palette_that_stays_in_this_browser(admin_page: Page):
    page = admin_page
    start_palette(page, "Neon")
    page.get_by_label("Accent colour", exact=True).fill("#ffff00")
    page.get_by_label("Background colour", exact=True).fill("#00ff00")

    # Yellow on a pale page can't carry text: PEA darkens it, and says so
    expect(page.get_by_text("What PEA adjusted")).to_be_visible()
    expect(page.locator(".palette-adjustments")).to_contain_text("Accent #ffff00 →")
    all_checks_pass(page)

    # The whole app shows the palette while it's edited, and the real parts drawn with it are readable
    assert theme_of(page) == ("custom", "light")
    for selector in [".palette-sample .bg-primary", ".palette-sample-link", ".palette-sample-muted", ".palette-badge",
                     ".palette-sample-error", ".palette-sample-selected", "h1", ".settings-nav [aria-current='page']"]:
        readable(page, selector)

    page.get_by_role("button", name="Save and use palette").click()
    expect(page.get_by_role("radio", name=re.compile("^Neon"))).to_be_checked()

    # Kept in this browser: still there after a reload, and used on every page
    page.reload()
    expect(page.get_by_role("radio", name=re.compile("^Neon"))).to_be_checked()
    assert theme_of(page) == ("custom", "light")
    stored = page.evaluate("() => JSON.parse(localStorage.getItem('pea.palettes.v1'))")
    assert [(p["name"], p["accent"], p["background"]) for p in stored] == [("Neon", "#ffff00", "#00ff00")]
    page.goto("/home")
    expect(page.locator("h1")).to_be_visible()
    assert theme_of(page) == ("custom", "light")
    readable(page, "h1")

    # Editing changes the palette in place
    page.goto("/settings/customization")
    page.get_by_role("button", name="Edit Neon").click()
    page.get_by_label("Name", exact=True).fill("Neon 2")
    page.get_by_role("button", name="Save palette").click()
    expect(page.locator(".palette-card")).to_have_count(1)
    expect(page.get_by_role("radio", name=re.compile("^Neon 2"))).to_be_checked()


def test_a_dark_palette_with_a_highlight_and_deleting_it(admin_page: Page):
    page = admin_page
    start_palette(page, "Night")
    page.get_by_role("radio", name="Dark", exact=True).check()

    # A colour that isn't one is refused, and the last good colour stays
    page.get_by_label("Accent colour", exact=True).fill("navy")
    expect(page.get_by_text("A colour looks like #1a6b7c.")).to_be_visible()
    page.get_by_label("Accent colour", exact=True).fill("#000080")
    expect(page.get_by_text("A colour looks like #1a6b7c.")).to_have_count(0)
    page.get_by_label("Background colour", exact=True).fill("#000000")
    page.get_by_label("Use a second colour for focus rings and highlights").check()
    page.get_by_label("Highlight colour", exact=True).fill("#800080")

    # Navy on a dark page is lightened, and so is the dark purple highlight
    expect(page.locator(".palette-adjustments")).to_contain_text("Lightened")
    expect(page.locator(".palette-adjustments")).to_contain_text("Highlight")
    all_checks_pass(page)
    assert theme_of(page) == ("custom", "dark")
    for selector in [".palette-sample .bg-primary", ".palette-sample-link", ".palette-sample-muted", ".palette-badge",
                     ".palette-sample-error", "h1"]:
        readable(page, selector)

    page.get_by_role("button", name="Save and use palette").click()
    assert theme_of(page) == ("custom", "dark")

    # Deleting the palette in use goes back to PEA Light
    page.get_by_role("button", name="Delete Night").click()
    expect(page.get_by_role("alertdialog")).to_contain_text("You're using this palette")
    page.get_by_role("button", name="Delete palette").click()
    expect(page.locator(".palette-card")).to_have_count(0)
    assert theme_of(page) == (None, None)
    assert page.evaluate("() => localStorage.getItem('pea.palettes.v1')") == "[]"
    assert json.loads(page.evaluate("() => localStorage.getItem('pea.settings.v1')"))["theme"] == "light"


def test_reset_puts_the_default_colours_back_but_keeps_the_name(admin_page: Page):
    page = admin_page
    start_palette(page, "Experiment")
    page.get_by_role("radio", name="Dark", exact=True).check()
    accent, background = (page.get_by_label(f"{name} colour", exact=True) for name in ("Accent", "Background"))
    accent.fill("#ff00ff")
    background.fill("#00ff00")
    highlight = page.get_by_label("Use a second colour for focus rings and highlights")
    highlight.check()
    page.get_by_label("Highlight colour", exact=True).fill("#800080")
    accent.fill("not a colour")  # half-typed text goes too

    page.get_by_role("button", name="Reset colours").click()
    expect(accent).to_have_value("#16697a")
    expect(background).to_have_value("#ede7e3")
    expect(highlight).not_to_be_checked()
    expect(page.get_by_label("Name", exact=True)).to_have_value("Experiment")
    assert theme_of(page) == ("custom", "dark")  # the preview follows; brightness isn't a colour

    # Also when editing a saved palette; nothing is stored until it's saved
    accent.fill("#ff00ff")
    page.get_by_role("button", name="Save and use palette").click()
    page.get_by_role("button", name="Edit Experiment").click()
    expect(accent).to_have_value("#ff00ff")
    page.get_by_role("button", name="Reset colours").click()
    expect(accent).to_have_value("#16697a")
    stored = "() => JSON.parse(localStorage.getItem('pea.palettes.v1'))[0].accent"
    assert page.evaluate(stored) == "#ff00ff"
    page.get_by_role("button", name="Save palette").click()
    assert page.evaluate(stored) == "#16697a"


def test_cancelling_the_editor_puts_the_chosen_theme_back(admin_page: Page):
    page = admin_page
    page.goto("/settings/customization")
    page.locator("label.theme-option", has_text="Ocean Breeze").click()  # the radio is visually hidden in its card
    expect(page.get_by_role("radio", name=re.compile("^Ocean Breeze"))).to_be_checked()
    assert theme_of(page) == ("ocean", "light")
    page.get_by_role("button", name="Create palette").click()
    page.get_by_label("Accent colour", exact=True).fill("#ff00ff")
    assert theme_of(page) == ("custom", "light")
    page.get_by_role("button", name="Cancel").last.click()
    assert theme_of(page) == ("ocean", "light")
    expect(page.locator(".palette-card")).to_have_count(0)
    expect(page.get_by_role("button", name="Create palette")).to_be_focused()


def test_error_text_is_readable_on_the_built_in_dark_themes(admin_page: Page, tmp_path):
    """Error text and filled delete buttons share one colour (--destructive); on the dark themes it's a light red that
    reads on dark cards, and delete buttons write their text in the page colour"""
    from PIL import Image

    page = admin_page
    small = tmp_path / "small.png"
    Image.new("RGB", (120, 120), (20, 20, 20)).save(small)
    for theme in ["dark", "black-gold", "twilight"]:
        page.goto("/home")
        page.evaluate("theme => localStorage.setItem('pea.settings.v1', JSON.stringify({ theme }))", theme)
        page.goto("/profile")
        assert theme_of(page) == (theme, "dark")
        header = page.get_by_role("region", name="Your details")
        with page.expect_file_chooser() as chooser:
            header.get_by_role("button", name=re.compile("^(Add a photo|Change your photo)$")).click()
        chooser.value.set_files(small)
        expect(header.locator(".field-error")).to_contain_text("400×400")  # an error, in the error colour
        readable(page, ".profile-photo .field-error")
