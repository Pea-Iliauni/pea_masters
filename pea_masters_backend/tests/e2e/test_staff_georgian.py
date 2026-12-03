"""The pages of Admins and Coordinators in Georgian: people, adding people from Excel, sending and reviewing
evaluations, and the form editor. Sorts after test_results_excel.py, whose submitted evaluation it opens."""

import re
import uuid
import zipfile

from playwright.sync_api import Page, expect
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Evaluation
from tests.e2e.conftest import APP_URL
from tests.e2e.test_georgian import accessible, fits

ENGLISH = re.compile(r"People|Add |Send |Review|Remove|Select|Search|Department|Points|Save|The |form\b")


def checked(page: Page) -> None:
    """No English is left, the checker has nothing to say, and the page fits a small laptop and a phone"""
    assert not ENGLISH.search(re.sub(r"Test Admin|\S+@\S+", "", page.locator(".page-heading").first.inner_text()))
    accessible(page)
    for width in (1100, 360):
        page.set_viewport_size({"width": width, "height": 800})
        fits(page)
    page.set_viewport_size({"width": 1400, "height": 900})


def test_people_pages_in_georgian(admin_page: Page, organization, shot, tmp_path):
    page = admin_page
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("/people")
    page.get_by_role("button", name="KA", exact=True).click()
    expect(page.get_by_role("heading", level=1, name="თანამშრომლები")).to_be_visible()
    row = page.get_by_role("row").filter(has_text="e2e.admin@iliauni.edu.ge")
    expect(row).to_contain_text("ადმინისტრატორი")
    checked(page)
    shot(page, "georgian-11-people")
    tabs = page.locator(".dashboard-content [role=tab]")
    for index in range(1, tabs.count()):
        tabs.nth(index).click()
        page.wait_for_load_state("networkidle")
        checked(page)
    # A mistake in the form is explained in Georgian
    page.get_by_role("tab", name="სტრუქტურა").click()
    page.get_by_role("button", name="ფაკულტეტის დამატება").click()
    page.get_by_role("dialog").get_by_role("button", name="ფაკულტეტის დამატება").click()
    expect(page.get_by_text("მიუთითეთ ინგლისური სახელი.")).to_be_visible()
    # So is what the server refuses, and a server that can't be reached
    dialog = page.get_by_role("dialog")
    faculty = f"Faculty of Messages {uuid.uuid4().hex[:6]}"
    made = page.request.post(f"{APP_URL}/api/v1/orgs/{organization['org_id']}/units",
                             data={"kind": "faculty", "name_en": faculty})
    assert made.ok
    dialog.get_by_label("სახელი ინგლისურად *").fill(faculty)
    dialog.get_by_role("button", name="ფაკულტეტის დამატება").click()
    expect(dialog.get_by_role("alert")).to_have_text(f"ფაკულტეტი სახელით „{faculty}“ უკვე არსებობს.")
    page.route("**/api/v1/orgs/*/units", lambda route: route.abort())
    dialog.get_by_role("button", name="ფაკულტეტის დამატება").click()
    expect(dialog.get_by_role("alert")).to_contain_text("PEA-ს სერვერთან დაკავშირება ვერ მოხერხდა.")
    page.unroute("**/api/v1/orgs/*/units")

    page.goto("/admin/people/import")
    expect(page.get_by_role("button", name="შაბლონის ჩამოტვირთვა")).to_be_visible()
    with page.expect_download() as download:
        page.get_by_role("button", name="შაბლონის ჩამოტვირთვა").click()
    template = tmp_path / "template.xlsx"
    download.value.save_as(template)
    with zipfile.ZipFile(template) as book:
        xml = "".join(book.read(name).decode() for name in book.namelist() if name.endswith(".xml"))
    for text in ("ელფოსტა", "როგორ შევავსოთ", "კოორდინატორი + მკვლევარი", "Structure!$F$2"):
        assert text in xml
    # The template's Georgian titles are read back
    page.locator("input[type=file]").set_input_files(template)
    expect(page.get_by_text("ფაილში სვეტების სათაურები არის")).to_be_visible()
    page.get_by_label(re.compile("^ელფოსტა, ")).first.fill("not-an-email")
    page.get_by_role("button", name=re.compile("რეგისტრაცია")).first.click()
    expect(page.get_by_text("ელფოსტის მისამართი არასწორია.")).to_be_visible()
    checked(page)
    shot(page, "georgian-12-import")
    assert not errors, errors


def test_evaluation_pages_in_georgian(admin_page: Page, organization, shot):
    page = admin_page
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("/admin/evaluations")
    page.get_by_role("button", name="KA", exact=True).click()
    expect(page.get_by_role("button", name=re.compile("შედეგების ჩამოტვირთვა"))).to_be_visible()
    checked(page)
    shot(page, "georgian-13-evaluations")

    with SessionLocal() as db:
        evaluation = db.scalar(select(Evaluation.id).where(Evaluation.submitted_at.is_not(None)).limit(1))
    page.goto(f"/admin/evaluations/{evaluation}?org={organization['org_id']}")
    expect(page.get_by_role("heading", name="თქვენი გადაწყვეტილება")).to_be_visible()
    expect(page.locator(".review-decision").first).not_to_contain_text(re.compile("Approve|Entries|sent"))
    checked(page)
    shot(page, "georgian-14-review")
    with page.expect_download() as download:
        page.get_by_role("button", name="ჩამოტვირთვა (Excel)").click()
    assert download.value.suggested_filename.startswith("PEA შეფასება - ")

    page.goto("/admin/evaluation-forms")
    expect(page.get_by_role("button", name="ახალი ფორმა")).to_be_visible()
    checked(page)
    page.get_by_role("button", name=re.compile("^ნახვა")).first.click()
    expect(page.get_by_text("ეს ილიაუნის სტანდარტული ფორმაა")).to_be_visible()
    checked(page)
    page.goto("/admin/evaluation-forms/new")
    page.get_by_label("სახელი (ქართულად)").first.fill("ფორმა")
    page.get_by_role("button", name=re.compile("შენახვა")).first.click()
    expect(page.get_by_text("დაარქვით ფორმას სახელი.")).to_be_visible()
    checked(page)
    shot(page, "georgian-15-form-editor")
    assert not errors, errors
