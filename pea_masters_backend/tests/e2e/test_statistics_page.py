"""Administration → Statistics end to end. Six researchers in two departments submit forms with different numbers of
articles, their coordinators approve them; the Admin looks at the university and a faculty, runs an analysis, makes
a report, saves it all as a shared board and downloads the data; a coordinator sees only their own researchers, also
on the shared board; a researcher can't open the page.

Browser tests share one database and units can't be deleted, so this file must sort after test_people_page.py
(which expects a single faculty)."""

import re
from datetime import date, timedelta

from playwright.sync_api import Page, expect
from sqlalchemy import select, update

from app.db import SessionLocal
from app.evaluations import BUILT_IN_FORMS, built_in_structure
from app.models import AuditLog, Evaluation, EvaluationPeriod
from tests.e2e.conftest import APP_URL
from tests.e2e.test_results_excel import read_xlsx

FACULTY = "Faculty of Numbers"
PERIOD = "Annual evaluation (statistics tests)"
LAST_YEAR = "Last year (statistics tests)"
ARTICLE = "isu-2-1"  # 50 points each
ANA = ("ana.algebra.coord@iliauni.edu.ge", "Ana Algebracoord")
GIO = ("gio.geometry.coord@iliauni.edu.ge", "Gio Geometrycoord")
# (email, name, department, articles)
RESEARCHERS = [
    ("lela.algebra@iliauni.edu.ge", "Lela Algebra", "Algebra", 1),
    ("temo.algebra@iliauni.edu.ge", "Temo Algebra", "Algebra", 2),
    ("keti.algebra@iliauni.edu.ge", "Keti Algebra", "Algebra", 3),
    ("dato.geometry@iliauni.edu.ge", "Dato Geometry", "Geometry", 3),
    ("nana.geometry@iliauni.edu.ge", "Nana Geometry", "Geometry", 4),
    ("zura.geometry@iliauni.edu.ge", "Zura Geometry", "Geometry", 4),
]


def ok(page: Page, method: str, path: str, **kwargs):
    response = page.request.fetch(f"{APP_URL}/api/v1{path}", method=method, **kwargs)
    assert response.ok, f"{method} {path}: {response.status} {response.text()}"
    return response.json()


def give_evaluation(org_id, period_id, user_id, sent_by) -> str:
    with SessionLocal() as db:
        isu = BUILT_IN_FORMS["isu-self-assessment"]
        evaluation = Evaluation(organization_id=org_id, period_id=period_id, user_id=user_id,
                                form_ref="isu-self-assessment", form_name=isu.name.en,
                                form_structure=built_in_structure(isu).model_dump(mode="json"), sent_by=sent_by)
        db.add(evaluation)
        db.commit()
        existing = db.scalar(select(Evaluation.id).where(Evaluation.id == evaluation.id))
        return str(existing)


def set_up(admin_page: Page, organization, google_sign_in) -> None:
    org = organization["org_id"]
    base = f"/orgs/{org}"
    faculty = ok(admin_page, "POST", f"{base}/units", data={"kind": "faculty", "name_en": FACULTY})["id"]
    departments = {name: ok(admin_page, "POST", f"{base}/units", data={
        "kind": "department", "name_en": name, "parent_id": faculty})["id"] for name in ("Algebra", "Geometry")}
    coordinators = {}
    for (email, name), department in ((ANA, "Algebra"), (GIO, "Geometry")):
        coordinators[department] = ok(admin_page, "POST", f"{base}/people", data={
            "email": email, "display_name": name, "roles": ["coordinator", "member"],
            "department_id": departments[department], "coordinates_unit_id": departments[department]})["id"]
    today = date.today()
    periods = [ok(admin_page, "POST", f"{base}/evaluation-periods", data={
        "name": name, "starts_on": str(today - timedelta(days=5)), "ends_on": str(today + timedelta(days=30)),
        "publication_from": 2024, "publication_to": 2026})["id"] for name in (LAST_YEAR, PERIOD)]
    for email, name, department, articles in RESEARCHERS:
        person = ok(admin_page, "POST", f"{base}/people", data={
            "email": email, "display_name": name, "roles": ["member"], "department_id": departments[department]})["id"]
        # Last year: one article fewer, but at least one
        for period, number in zip(periods, (max(1, articles - 1), articles), strict=True):
            evaluation = give_evaluation(org, period, person, coordinators[department])
            researcher = google_sign_in(email, name)
            entries = [ok(researcher, "POST", f"/me/evaluations/{evaluation}/entries", data={
                "item_id": ARTICLE, "description": f"Article {i + 1}"})["id"] for i in range(number)]
            ok(researcher, "POST", f"/me/evaluations/{evaluation}/submit", data={"confirm": True})
            coordinator = google_sign_in(*(ANA if department == "Algebra" else GIO))
            for entry in entries:
                ok(coordinator, "PUT", f"{base}/evaluations/{evaluation}/entries/{entry}/review",
                   data={"decision": "approved"})
    with SessionLocal() as db:  # a year ago, and over
        db.execute(update(EvaluationPeriod).where(EvaluationPeriod.id == periods[0]).values(
            starts_on=today - timedelta(days=370), ends_on=today - timedelta(days=330)))
        db.commit()


def choose_period(page: Page) -> None:
    page.goto("/admin/statistics")
    page.get_by_label("Period").select_option(label=PERIOD)
    expect(page.get_by_role("status").filter(has_text="Working out")).to_have_count(0)


def kpi(page: Page, label: str):
    return page.locator(".stats-kpi").filter(has=page.get_by_text(label, exact=True)).locator(".stats-kpi-value")


def plot(page: Page):
    return page.get_by_role("combobox", name="Plot", exact=True)


def re_option(page: Page, start: str) -> str:
    """The transform whose name starts like this"""
    return page.get_by_label("Use Score (approved entries) as").locator("option", has_text=start).text_content()


def every_plot(page: Page, how_many: int) -> None:
    """Every plot offered for the result is drawn"""
    names = plot(page).locator("option").all_text_contents()
    assert len(names) == how_many, names
    card = page.locator("#result-heading").locator("xpath=ancestor::section")
    for name in names:
        plot(page).select_option(label=name)
        expect(card.locator("svg[role=img]")).to_have_count(1)
        assert "NaN" not in card.locator("svg[role=img]").evaluate("svg => svg.outerHTML"), name


def test_statistics_for_the_university_a_faculty_a_department_and_a_person(admin_page: Page, organization,
                                                                            google_sign_in, tmp_path):
    set_up(admin_page, organization, google_sign_in)

    # The Admin: the whole university
    page = admin_page
    page.goto("/home")
    page.locator(".dashboard-sidebar").get_by_role("button", name="Statistics").click()
    expect(page).to_have_url(re.compile("/admin/statistics$"))
    choose_period(page)
    expect(page.get_by_role("tab", name="University")).to_have_attribute("aria-selected", "true")
    expect(kpi(page, "People")).to_have_text("6")
    expect(kpi(page, "Submitted")).to_have_text("6")
    expect(kpi(page, "Median score")).to_have_text("150")  # 50, 100, 150, 150, 200, 200: the middle two are 150
    expect(page.get_by_role("img", name=re.compile("^Histogram of score"))).to_be_visible()
    expect(page.get_by_role("heading", name="By faculty")).to_be_visible()

    # A faculty: its departments compared, with a test and a verdict
    page.get_by_role("tab", name="Faculty").click()
    page.get_by_label("Faculty", exact=True).select_option(label=FACULTY)
    expect(page.get_by_role("heading", name="By department")).to_be_visible()
    expect(page.get_by_role("img", name=re.compile("^Box plots"))).to_be_visible()
    expect(page.locator(".stats-verdict").first).to_contain_text("The groups")

    # Analyse: department against score, the test chosen and its effect size
    page.get_by_role("tab", name="Analyse").click()
    page.get_by_role("radio", name=re.compile("^Two variables")).check()
    page.get_by_label("First variable").select_option(label="Department")
    page.get_by_label("Second variable").select_option(label="Score (approved entries)")
    page.get_by_role("button", name="Run analysis").click()
    result = page.get_by_role("region", name="Department and Score (approved entries)")
    expect(result.locator(".stats-verdict")).to_contain_text("Effect size")
    expect(result.get_by_role("row", name=re.compile("^Algebra 3"))).to_be_visible()
    expect(result.get_by_role("cell", name="Yes")).to_have_count(1)  # one test used, chosen by normality

    # Any plot that suits the pair, without working it out again; a number can come first too
    every_plot(page, 8)
    for first, second, plots in [("Score (approved entries)", "Department", 8), ("Score (approved entries)",
                                 "Entries sent", 7), ("Department", "Status", 4)]:
        page.get_by_label("First variable").select_option(label=first)
        page.get_by_label("Second variable").select_option(label=second)
        page.get_by_role("button", name="Run analysis").click()
        expect(page.get_by_role("heading", name=f"{first} and {second}", exact=True)).to_be_visible()
        if (first, second) == ("Score (approved entries)", "Department"):
            # The axis names the number, not the category
            plot(page).select_option(label="Box plot")
            expect(page.locator("#result-heading").locator("xpath=ancestor::section").locator(
                ".chart-axis-title")).to_have_text("Score (approved entries)")
        every_plot(page, plots)
    page.get_by_label("First variable").select_option(label="Department")

    # One variable: its centre, spread and shape
    page.get_by_role("radio", name=re.compile("^One variable")).check()
    page.get_by_label("Variable", exact=True).select_option(label="Score (approved entries)")
    page.get_by_role("button", name="Run analysis").click()
    expect(page.locator(".stats-dl")).to_contain_text("Median")
    every_plot(page, 7)
    plot(page).select_option(label="Box plot")
    expect(page.get_by_role("img", name=re.compile("^Box plot of"))).to_be_visible()

    # The report: this analysis goes in, the items section stays out
    page.get_by_role("button", name="Add to report").click()
    report_bar = page.get_by_role("region", name="Report")
    expect(report_bar).to_contain_text("Score (approved entries)")

    # The same button takes it out again, and puts it back
    page.get_by_role("button", name="Remove from report", exact=True).click()
    expect(report_bar).not_to_contain_text("Score (approved entries)")
    page.get_by_role("button", name="Add to report").click()
    expect(report_bar).to_contain_text("Score (approved entries)")
    expect(page.get_by_role("button", name="Remove from report", exact=True)).to_be_visible()
    page.get_by_role("tab", name="Overview").click()
    items = page.get_by_role("region", name=re.compile("^Items"))
    items.get_by_label("Include in report").uncheck()
    expect(report_bar).to_contain_text("5 of 6 overview sections and 1 analysis")

    # Excel: one sheet per section and analysis
    with page.expect_download() as download:
        report_bar.get_by_role("button", name="Report (Excel)").click()
    report = tmp_path / "report.xlsx"
    download.value.save_as(report)
    sheets = read_xlsx(report)
    assert list(sheets) == ["About", "Key figures", "Score distribution", "Groups compared", "Parts of the form",
                            "Where the forms are", "Analysis 1"]
    about = {row[0]: row[1] for row in sheets["About"] if len(row) > 1}
    assert about["Period"] == PERIOD and about["People"] == FACULTY

    # PDF: the browser prints the report (caught here instead of opening the print dialog)
    page.evaluate("""() => { window.__printed = []; window.print = () => {
        window.__printed.push(document.querySelector('.stats-report')?.innerText ?? '') } }""")
    report_bar.get_by_role("button", name="Report (PDF)").click()
    page.wait_for_function("() => window.__printed.length === 1")
    printed = page.evaluate("() => window.__printed[0]")
    assert "Statistics report" in printed and PERIOD in printed and "Analysis 1: Score (approved entries)" in printed
    assert "By department" in printed and "Items: what people enter" not in printed
    page.evaluate("() => window.dispatchEvent(new Event('afterprint'))")
    expect(page.locator(".stats-report")).to_have_count(0)
    with SessionLocal() as db:
        formats = [row.after["format"] for row in db.scalars(
            select(AuditLog).where(AuditLog.action == "statistics.report_downloaded").order_by(AuditLog.id)).all()]
    assert formats[-2:] == ["excel", "pdf"]

    # A board: the analysis moved first, with a note, saved and shared
    entries = report_bar.locator(".stats-item-title")
    report_bar.get_by_role("button", name="Move Score (approved entries) up").click()
    expect(entries.nth(4)).to_contain_text("Score (approved entries)")
    for _ in range(4):
        report_bar.get_by_role("button", name="Move Score (approved entries) up").click()
    expect(entries.first).to_contain_text("Score (approved entries)")
    report_bar.get_by_role("button", name="Add note on Score (approved entries)").click()
    report_bar.get_by_role("textbox", name="Note on Score (approved entries)").fill("Most score between 100 and 200.")
    boards = page.get_by_role("region", name="Board", exact=True)
    boards.get_by_role("button", name="Save as a board").click()
    boards.get_by_label("Board name").fill("Faculty review")
    boards.get_by_label("Share with the organization's Admins and Coordinators").check()
    boards.get_by_role("button", name="Save board").click()
    expect(boards.get_by_role("status")).to_have_text("Saved.")
    expect(boards.get_by_label("Name", exact=True)).to_have_value("Faculty review")
    page.get_by_role("tab", name="University").click()
    expect(boards.get_by_role("status")).to_have_text("Unsaved changes.")

    # A new board starts from the standard sections; opening the saved one puts everything back
    boards.get_by_label("Board", exact=True).select_option(label="New board")
    expect(entries).to_have_count(6)
    boards.get_by_label("Board", exact=True).select_option(label="Faculty review (shared)")
    expect(page.get_by_role("tab", name="Faculty")).to_have_attribute("aria-selected", "true")
    expect(entries).to_have_count(6)
    expect(entries.first).to_contain_text("Score (approved entries)")
    expect(report_bar.get_by_text("working it out")).to_have_count(0)  # the analysis is worked out again
    expect(report_bar.locator(".stats-note")).to_have_text("Most score between 100 and 200.")
    expect(boards.get_by_role("status")).to_have_text("Saved.")

    # Several variables at once: each method, and one of them in the report
    page.get_by_role("tab", name="Analyse").click()
    page.get_by_role("radio", name=re.compile("^Several variables")).check()
    method = page.get_by_label("Method")
    for name, ticked, heading, plots in [
            ("Correlation matrix", ["Entries sent", "Points claimed"], "Correlation matrix", 2),
            ("What explains a number (regression)", ["Department"], "What explains Score (approved entries)", 3),
            ("Main patterns (PCA)", ["Score (approved entries)", "Entries sent", "Points claimed"],
             "Main patterns (PCA)", 3),
            ("Similar people (clusters)", ["Score (approved entries)", "Entries sent"], "Groups of similar people", 2)]:
        method.select_option(label=name)
        for box in page.get_by_role("group", name=re.compile("chosen")).get_by_role("checkbox").all():
            box.set_checked(False)
        for label in ticked:
            page.get_by_role("checkbox", name=label, exact=True).check()
        page.get_by_role("button", name="Run analysis").click()
        expect(page.get_by_role("heading", name=heading, exact=True)).to_be_visible()
        assert plot(page).locator("option").count() == plots
        for choice in plot(page).locator("option").all_text_contents():
            plot(page).select_option(label=choice)
            card = page.locator("#result-heading").locator("xpath=ancestor::section")
            expect(card.locator(".chart").first).to_be_visible()
            assert "NaN" not in card.evaluate("card => card.outerHTML"), choice
    page.get_by_role("button", name="Add to report").click()
    expect(entries.last).to_contain_text("Similar people (clusters)")
    with page.expect_download() as download:
        report_bar.get_by_role("button", name="Report (Excel)").click()
    download.value.save_as(report)
    assert ["Person", "Department", "Group"] in read_xlsx(report)["Analysis 2"]
    report_bar.get_by_role("button", name="Remove Similar people (clusters) from the report").click()

    # Too few people for two categories together: a reason, not a crash
    method.select_option(label="Two categories together (two-way ANOVA)")
    for label in ["Department", "Status"]:
        page.get_by_role("checkbox", name=label, exact=True).check()
    page.get_by_role("button", name="Run analysis").click()
    expect(page.get_by_role("alert")).to_contain_text("at least two groups")

    # A transformed variable
    page.get_by_role("radio", name=re.compile("^One variable")).check()
    page.get_by_label("Use Score (approved entries) as").select_option(label=re_option(page, "Log"))
    page.get_by_role("button", name="Run analysis").click()
    expect(page.get_by_role("heading", name="log(1 + Score (approved entries))")).to_be_visible()

    # Two periods: the same six people, five with one more article and one the same
    page.get_by_role("tab", name="Compare periods").click()
    page.get_by_label("Compare with").select_option(label=LAST_YEAR)
    page.get_by_role("button", name="Compare", exact=True).click()
    compared = page.get_by_role("region", name=f"Score (approved entries): {LAST_YEAR} and {PERIOD}")
    expect(compared.locator(".stats-verdict")).to_contain_text("can't rule out chance")  # only five changed
    for label, value in [("People in both periods", "6"), ("Rose", "5"), ("Fell", "0"), ("Same", "1")]:
        expect(kpi(page, label)).to_have_text(value)
    expect(compared.get_by_role("row", name=re.compile("^Algebra 3 50 100"))).to_be_visible()
    every_plot(page, 3)
    plot(page).select_option(label="Change per person")
    compared.get_by_role("button", name="Add to report").click()
    expect(entries).to_have_count(7)
    with page.expect_download() as download:
        report_bar.get_by_role("button", name="Report (Excel)").click()
    download.value.save_as(report)
    sheet = read_xlsx(report)["Analysis 2"]
    assert ["Before", LAST_YEAR] in sheet and ["Temo Algebra", "Algebra", "50", "100", "50"] in sheet
    boards.get_by_role("button", name="Save changes").click()
    expect(boards.get_by_role("status")).to_have_text("Saved.")

    # The data, and its download
    page.get_by_role("tab", name="Data").click()
    expect(page.get_by_role("heading", name="The rows")).to_be_visible()
    expect(page.get_by_role("region", name="Possible duplicates")).to_contain_text("None found")
    expect(page.locator("#rows-heading").locator("xpath=ancestor::section").locator("tbody tr")).to_have_count(6)
    with page.expect_download() as download:
        page.get_by_role("button", name="Download data (Excel)").click()
    assert download.value.suggested_filename == f"PEA statistics - {PERIOD} - {FACULTY}.xlsx"

    # A coordinator: only their own researchers, and one of them compared with the department
    coordinator = google_sign_in(*ANA)
    choose_period(coordinator)
    expect(coordinator.get_by_role("tab", name="University")).to_have_count(0)
    expect(coordinator.get_by_role("tab", name="My researchers")).to_have_attribute("aria-selected", "true")
    expect(kpi(coordinator, "People")).to_have_text("3")
    coordinator.get_by_role("tab", name="Data").click()
    expect(coordinator.get_by_role("heading", name="The rows")).to_be_visible()
    expect(coordinator.get_by_text("Geometry")).to_have_count(0)
    coordinator.get_by_role("tab", name="Person").click()
    coordinator.get_by_label("Person", exact=True).select_option(label="Keti Algebra (Algebra)")
    expect(coordinator.get_by_role("heading", name="Keti Algebra")).to_be_visible()
    score = coordinator.get_by_role("row", name=re.compile("^Score \\(approved entries\\)"))
    expect(score).to_contain_text("150")  # three approved articles
    expect(score).to_contain_text("100%")  # the highest in Algebra

    # The shared board: the coordinator opens it on their own researchers, and can't change it
    choose_period(coordinator)
    shared = coordinator.get_by_role("region", name="Board", exact=True)
    picker = shared.get_by_label("Board", exact=True)
    picker.select_option(label=picker.locator("option", has_text="Faculty review · ").text_content())
    expect(shared.get_by_role("status")).to_contain_text("Shared by")
    expect(shared.get_by_role("button", name="Save changes")).to_have_count(0)
    expect(coordinator.get_by_role("tab", name="My researchers")).to_have_attribute("aria-selected", "true")
    expect(kpi(coordinator, "People")).to_have_text("3")
    expect(coordinator.get_by_role("region", name="Report").locator(".stats-note")).to_have_text(
        "Most score between 100 and 200.")

    # The comparison on it too: only the coordinator's three people
    coordinator.get_by_role("tab", name="Compare periods").click()
    coordinator.get_by_label("Compare with").select_option(label=LAST_YEAR)
    coordinator.get_by_role("button", name="Compare", exact=True).click()
    expect(kpi(coordinator, "People in both periods")).to_have_text("3")

    # A researcher can't open it
    researcher = google_sign_in(RESEARCHERS[0][0], RESEARCHERS[0][1])
    researcher.goto("/admin/statistics")
    researcher.wait_for_url(f"{APP_URL}/home")
