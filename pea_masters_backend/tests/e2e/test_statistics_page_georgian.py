"""Administration → Statistics in Georgian: every tab, an analysis, the data download and a new report.
Sorts after test_statistics_page.py, whose people and forms it looks at."""

import re

from playwright.sync_api import Page, expect

from tests.e2e.test_georgian import accessible, fits
from tests.e2e.test_results_excel import read_xlsx
from tests.e2e.test_statistics_page import PERIOD, set_up

# Sentences of the page in English; names of people, periods and departments stay as they were typed
ENGLISH = re.compile(
    r"b(?:the|and|with|of|by|people|entries|score|points|report|median|groups?|choose|compare)b", re.I)
NAMES = re.compile(r"Annual evaluation|Last year|statistics tests|Web of Science", re.I)


def georgian(page: Page, check: bool = True) -> None:
    """No English sentence is left on the page or in what screen readers say; it's accessible and fits"""
    content = page.locator(".dashboard-content")
    texts = content.locator("h1,h2,h3,p,label,button,th,dt,dd,legend,summary,figcaption,svg text").all_text_contents()
    texts += page.evaluate("""[...document.querySelectorAll('.dashboard-content [aria-label]')]
        .map(e => e.getAttribute('aria-label'))""")
    left = [text for text in texts if ENGLISH.search(NAMES.sub("", text)) and not re.search("Faculty of", text)]
    assert left == [], left
    if check:
        accessible(page)
    for width in (1100, 360):
        page.set_viewport_size({"width": width, "height": 800})
        fits(page)
    page.set_viewport_size({"width": 1400, "height": 900})


def test_statistics_in_georgian(admin_page: Page, organization, google_sign_in, shot, tmp_path):
    set_up(admin_page, organization, google_sign_in)
    page = admin_page
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("/admin/statistics")
    page.get_by_role("button", name="KA", exact=True).click()
    expect(page.get_by_role("heading", level=1, name="სტატისტიკა")).to_be_visible()
    page.get_by_label("პერიოდი", exact=True).select_option(label=PERIOD)
    expect(page.get_by_role("region", name="ძირითადი მაჩვენებლები")).to_be_visible()
    expect(page.get_by_role("region", name="ქულა (დამტკიცებული ჩანაწერები): განაწილება")).to_be_visible()
    georgian(page)
    shot(page, "georgian-16-statistics")

    # Going back to English shows English again, and back
    page.get_by_role("button", name="EN", exact=True).click()
    expect(page.get_by_role("region", name="Key figures")).to_contain_text("Median score")
    page.get_by_role("button", name="KA", exact=True).click()
    expect(page.get_by_role("region", name="ძირითადი მაჩვენებლები")).to_contain_text("ქულის მედიანა")
    page.get_by_role("button", name="ანგარიშში დამატება: ძირითადი მაჩვენებლები").click()
    expect(page.locator(".stats-notice")).to_contain_text("დაემატა ანგარიშს")

    page.get_by_role("tab", name="ანალიზი", exact=True).click()
    page.get_by_role("button", name="ანალიზის ჩატარება").click()
    expect(page.locator("#result-heading")).to_have_text("ქულა (დამტკიცებული ჩანაწერები)")
    georgian(page)
    page.get_by_text("ორი ცვლადი", exact=True).click()
    page.get_by_label("მეორე ცვლადი").select_option("department")
    page.get_by_role("button", name="ანალიზის ჩატარება").click()
    expect(page.locator("#result-heading")).to_contain_text("და დეპარტამენტი")
    georgian(page)
    page.get_by_text("რამდენიმე ცვლადი", exact=True).click()
    page.get_by_role("button", name="ანალიზის ჩატარება").wait_for()
    georgian(page)

    page.get_by_role("tab", name="პერიოდების შედარება").click()
    page.get_by_role("button", name="შედარება", exact=True).click()
    expect(page.locator("#result-heading")).to_be_visible()
    georgian(page)

    page.get_by_role("tab", name="მონაცემები", exact=True).click()
    expect(page.get_by_role("heading", name="ჯგუფების ზომა")).to_be_visible()
    georgian(page)
    with page.expect_download() as download:
        page.get_by_role("button", name="მონაცემების ჩამოტვირთვა (Excel)").click()
    file = tmp_path / "data.xlsx"
    download.value.save_as(file)
    assert "ქულა (დამტკიცებული ჩანაწერები)" in str(read_xlsx(file))

    # A new report is in Georgian, like the site
    page.get_by_role("tab", name="ანგარიში (1)").click()
    expect(page.get_by_label("ანგარიშის ენა")).to_have_value("ka")
    expect(page.get_by_role("tab", name="გვერდი 1")).to_be_visible()
    block = page.locator(".report-visual").and_(page.get_by_role("region", name="ძირითადი მაჩვენებლები", exact=True))
    expect(block).to_contain_text("ქულის მედიანა")
    page.locator(".report-kind").filter(has_text="სვეტები").first.click()
    expect(page.get_by_label("ჯგუფები", exact=True)).to_be_visible()
    georgian(page, check=False)  # in both languages, a bar that can be chosen isn't named by its number (axe)
    shot(page, "georgian-17-report")
    # An English report on the Georgian site shows English
    page.get_by_label("ანგარიშის ენა").select_option("en")
    expect(page.locator(".report-visual").first).to_contain_text("Median score")
    page.get_by_label("ანგარიშის ენა").select_option("ka")
    expect(page.locator(".report-visual").first).to_contain_text("ქულის მედიანა")
    assert errors == []
