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
from tests.e2e import fake_clarivate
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


def visual(page: Page, name: str):
    """A block of the report"""
    return page.locator(".report-visual").and_(page.get_by_role("region", name=name, exact=True))


_ready: list[bool] = []


def set_up(admin_page: Page, organization, google_sign_in) -> None:
    if _ready:
        return
    _ready.append(True)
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

    # Anything can be added to the report at once, and taken out again with the same button
    report_tab = page.get_by_role("tab", name=re.compile("^Report"))
    page.get_by_role("button", name="Add to report").click()
    expect(report_tab).to_have_text("Report (1)")
    page.get_by_role("button", name="Remove from report", exact=True).click()
    expect(report_tab).to_have_text("Report")
    page.get_by_role("button", name="Add to report").click()
    page.get_by_role("tab", name="Overview").click()
    page.get_by_role("button", name="Add to report: Key figures").click()
    page.get_by_role("button", name="Add to report: By department").click()
    expect(page.get_by_role("button", name="Remove from report: Key figures")).to_be_visible()
    expect(report_tab).to_have_text("Report (3)")

    # There it is, laid out, in the period and faculty already chosen: no name needed to download it
    page.get_by_role("button", name="Open the report").click()
    expect(visual(page, "Score (approved entries)").get_by_role("img", name=re.compile("^Box plot of"))).to_be_visible()
    expect(visual(page, "Key figures")).to_contain_text("Meet the total minimum")
    expect(visual(page, "Groups compared").locator(".stats-verdict")).to_contain_text("The groups")
    visual(page, "Key figures").get_by_role("button", name="Edit Key figures").click()
    page.get_by_label("Note", exact=True).fill("Everyone has submitted.")
    visual(page, "Score (approved entries)").get_by_role("button", name="Edit Score (approved entries)").click()
    page.get_by_label("Plot", exact=True).select_option(label="Histogram")
    expect(visual(page, "Score (approved entries)").get_by_role("img", name=re.compile("^Histogram"))).to_be_visible()
    with page.expect_download() as download:
        page.get_by_role("button", name="Excel", exact=True).click()
    report = tmp_path / "report.xlsx"
    download.value.save_as(report)
    sheets = read_xlsx(report)
    assert list(sheets) == ["About", "1. Page 1"]
    about = {row[0]: row[1] for row in sheets["About"] if len(row) > 1}
    assert about["Period"] == PERIOD and about["People"] == FACULTY
    assert ["Note", "Everyone has submitted."] in sheets["1. Page 1"] and ["Groups compared"] in sheets["1. Page 1"]

    # PDF: the browser prints the report (caught here instead of opening the print dialog)
    page.evaluate("""() => { window.__printed = []; window.print = () => {
        window.__printed.push(document.querySelector('.stats-report')?.innerText ?? '') } }""")
    page.get_by_role("button", name="PDF", exact=True).click()
    page.wait_for_function("() => window.__printed.length === 1")
    printed = page.evaluate("() => window.__printed[0]")
    assert "Statistics report" in printed and PERIOD in printed and "Groups compared" in printed
    assert "Everyone has submitted." in printed and "Items" not in printed and "Working it out" not in printed
    page.evaluate("() => window.dispatchEvent(new Event('afterprint'))")
    expect(page.locator(".stats-report")).to_have_count(0)
    with SessionLocal() as db:
        formats = [row.after["format"] for row in db.scalars(
            select(AuditLog).where(AuditLog.action == "statistics.report_downloaded").order_by(AuditLog.id)).all()]
    assert formats[-2:] == ["excel", "pdf"]

    # Saving asks for a name; then the report can be opened again, with everything it was made with
    page.get_by_role("button", name="Save", exact=True).click()
    expect(page.get_by_role("alert")).to_contain_text("Give the report a name")
    page.get_by_label("Report name").fill("Faculty review")
    page.get_by_role("button", name="Save", exact=True).click()
    expect(page.locator(".report-state")).to_have_text("Saved. Only you see it.")
    page.get_by_role("tab", name="University").click()
    expect(page.locator(".report-state")).to_have_text("Unsaved changes")
    page.get_by_label("Open a report").select_option(label="New report")
    page.get_by_role("button", name="Don't save").click()
    expect(report_tab).to_have_text("Report")
    page.get_by_label("Open a report").select_option(label="Faculty review")
    expect(page.get_by_role("tab", name="Faculty", exact=True).first).to_have_attribute("aria-selected", "true")
    expect(report_tab).to_have_text("Report (3)")
    expect(visual(page, "Groups compared").locator(".stats-verdict")).to_contain_text("The groups")
    expect(page.get_by_text("Everyone has submitted.")).to_be_visible()
    page.get_by_role("button", name="Publish", exact=True).click()
    expect(page.locator(".report-state")).to_have_text("Published")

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
    page.get_by_role("button", name="Open the report").click()
    clusters = visual(page, "Similar people (clusters)")
    expect(clusters.locator(".stats-verdict")).to_be_visible()
    with page.expect_download() as download:
        page.get_by_role("button", name="Excel", exact=True).click()
    download.value.save_as(report)
    assert ["Person", "Department", "Group"] in read_xlsx(report)["1. Page 1"]
    page.get_by_role("button", name="Edit", exact=True).click()
    clusters.get_by_role("button", name="Remove Similar people (clusters)").click()
    page.get_by_role("tab", name="Analyse").click()
    page.get_by_role("radio", name=re.compile("^Several variables")).check()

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
    page.get_by_role("button", name="Open the report").click()
    block = visual(page, f"Score (approved entries): compared with {LAST_YEAR}")
    expect(block.locator(".stats-verdict")).to_contain_text("can't rule out chance")
    with page.expect_download() as download:
        page.get_by_role("button", name="Excel", exact=True).click()
    download.value.save_as(report)
    sheet = read_xlsx(report)["1. Page 1"]
    assert ["Before", LAST_YEAR] in sheet and ["Temo Algebra", "Algebra", "50", "100", "50"] in sheet
    page.get_by_role("button", name="Publish changes").click()
    expect(page.locator(".report-state")).to_have_text("Published")
    link = page.url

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
    coordinator.get_by_role("tab", name="Overview").click()
    coordinator.get_by_label("Person", exact=True).select_option(label="Keti Algebra (Algebra)")
    expect(coordinator.get_by_role("heading", name="Keti Algebra")).to_be_visible()
    score = coordinator.get_by_role("row", name=re.compile("^Score \\(approved entries\\)"))
    expect(score).to_contain_text("150")  # three approved articles
    expect(score).to_contain_text("100%")  # the highest in Algebra

    # The published report, from its link: the coordinator sees their own researchers on it, and can't change it
    coordinator.goto(link)
    expect(coordinator.locator(".report-state")).to_contain_text("You see only the people you may see")
    expect(coordinator.get_by_role("tab", name="My researchers")).to_have_attribute("aria-selected", "true")
    expect(visual(coordinator, "Key figures").locator(".stats-kpi-value").first).to_have_text("3")
    expect(visual(coordinator, f"Score (approved entries): compared with {LAST_YEAR}")).not_to_contain_text("Geometry")
    expect(coordinator.get_by_role("button", name="Save", exact=True)).to_have_count(0)
    expect(coordinator.get_by_role("button", name="Edit", exact=True)).to_have_count(0)

    # The comparison on it too: only the coordinator's three people
    coordinator.get_by_role("tab", name="Compare periods").click()
    coordinator.get_by_label("Compare with").select_option(label=LAST_YEAR)
    coordinator.get_by_role("button", name="Compare", exact=True).click()
    expect(kpi(coordinator, "People in both periods")).to_have_text("3")

    # A researcher can't open it
    researcher = google_sign_in(RESEARCHERS[0][0], RESEARCHERS[0][1])
    researcher.goto("/admin/statistics")
    researcher.wait_for_url(f"{APP_URL}/home")


def test_web_of_science_numbers(admin_page: Page, organization, google_sign_in, shot):
    """Nobody's numbers are there until they're asked for; then they can be analysed and put in a report"""
    set_up(admin_page, organization, google_sign_in)
    for (email, name, *_), identifier in zip(RESEARCHERS[:2], ("LLL-1111-2020", "TTT-2222-2020"), strict=True):
        ok(google_sign_in(email, name), "PUT", "/me/profile/identifiers", data={"researcher_id": identifier})
    fake_clarivate.AUTHORS["LLL-1111-2020"] = [
        fake_clarivate.record("10.5555/pea.e2e.lela-1", "Rings", [("Algebra, Lela", "Algebra, L")], 9, 2025),
        fake_clarivate.record("10.5555/pea.e2e.lela-2", "Fields", [("Algebra, Lela", "Algebra, L")], 3, 2024)]
    page = admin_page
    choose_period(page)
    page.get_by_role("tab", name="Analyse").click()
    line = page.locator(".stats-wos")
    expect(line).to_contain_text("0 of 6 people checked")
    expect(line).to_contain_text("4 people without a ResearcherID or ORCID")
    line.get_by_role("button", name="Get the numbers").click()
    expect(line).to_contain_text("2 of 6 people checked, oldest on")
    expect(page.get_by_role("tab", name="Analyse")).to_have_attribute("aria-selected", "true")
    page.get_by_label("Variable", exact=True).select_option(label="Web of Science citations")
    expect(page.locator(".field-hint", has_text="found by the ResearcherID or ORCID")).to_be_visible()
    page.get_by_role("button", name="Run analysis").click()
    card = page.locator("#result-heading").locator("xpath=ancestor::section")
    expect(card).to_contain_text("Web of Science citations")
    expect(card.locator("svg[role=img]")).to_have_count(1)
    shot(page, "statistics-web-of-science")
    # Asked again the same day: nothing new to get
    line.get_by_role("button", name="Update the numbers").click()
    expect(line).to_contain_text("Everyone was checked in the last day")


def test_making_looking_at_and_publishing_a_report(admin_page: Page, organization, google_sign_in, tmp_path):
    set_up(admin_page, organization, google_sign_in)
    page = admin_page
    choose_period(page)
    page.get_by_role("tab", name="University").click()
    page.get_by_role("tab", name="Report").click()
    page.get_by_role("button", name="Ready-made pages").click()
    page.get_by_label("Report name").fill("Year in numbers")
    expect(visual(page, "People").locator(".report-card-value")).to_have_text("6")
    expect(visual(page, "Faculty and score (approved entries)").locator(".report-test")).to_be_visible()

    # A page of one's own: visuals added, changed, moved by hand and by buttons, undone
    page.get_by_role("button", name="Add page").click()
    page.get_by_label("Page name").fill("Mine")
    page.get_by_role("button", name="Bars", exact=True).click()
    page.get_by_role("button", name="Card", exact=True).click()
    page.get_by_label("Measure", exact=True).select_option(label="People")
    by_department = visual(page, "Median score by department")
    expect(by_department.get_by_role("button", name="Choose Algebra")).to_be_visible()
    card = visual(page, "People")
    # Dragged onto the bars it follows the pointer, the bars make room, and it lands in the first place
    before, bars_before = card.bounding_box(), by_department.bounding_box()
    title = card.get_by_role("heading").bounding_box()
    x, y = title["x"] + 20, title["y"] + 8
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x - 200, y + 10, steps=5)
    page.mouse.move(x - 333, y + 7, steps=5)
    page.wait_for_timeout(100)
    held = card.bounding_box()
    assert abs(held["x"] - (before["x"] - 333)) < 2 and abs(held["y"] - (before["y"] + 7)) < 2
    expect(page.locator(".report-landing")).to_be_visible()
    page.mouse.up()
    expect(page.locator(".report-landing")).to_have_count(0)
    page.wait_for_timeout(400)  # gliding into place
    assert abs(card.bounding_box()["y"] - before["y"]) < 2
    assert by_department.bounding_box()["y"] > bars_before["y"] + 50
    page.get_by_role("button", name="Undo").click()
    page.wait_for_timeout(400)
    assert abs(card.bounding_box()["x"] - before["x"]) < 2
    assert abs(by_department.bounding_box()["y"] - bars_before["y"]) < 2

    # Escape takes a drag back, and a block is removed from its own header
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x - 300, y + 40, steps=5)
    page.keyboard.press("Escape")
    page.mouse.up()
    page.wait_for_timeout(400)
    assert abs(card.bounding_box()["x"] - before["x"]) < 2
    card.get_by_role("button", name="Remove People").click()
    expect(card).to_have_count(0)
    page.get_by_role("button", name="Undo").click()
    card.get_by_role("button", name="Edit People").click()
    page.get_by_label("Width (of 12)").fill("6")
    page.wait_for_timeout(400)
    assert card.bounding_box()["width"] > before["width"] * 1.7

    # A measure of one's own
    page.get_by_role("button", name="New measure").click()
    page.get_by_label("Measure name").fill("150 points or more")
    page.get_by_label("Who counts").select_option(label="Score (approved entries)")
    page.get_by_label("Value", exact=True).fill("150")
    page.get_by_role("button", name="Add measure").click()
    page.get_by_label("Measure", exact=True).select_option(label="150 points or more")
    card = visual(page, "150 points or more")
    expect(card.locator(".report-card-value")).to_have_text("4")

    # A filter on the page, and taken away again
    page.get_by_label("Add a filter: This page").select_option(label="Department")
    page.get_by_role("group", name="Filters: This page").get_by_label("Algebra").uncheck()
    expect(card.locator(".report-card-value")).to_have_text("3")
    page.get_by_role("button", name="Remove the Department filter from this page").click()
    expect(card.locator(".report-card-value")).to_have_text("4")

    # Choosing a bar filters the other visuals, not itself; it can be kept as a bookmark
    by_department.get_by_role("button", name="Choose Algebra").click()
    expect(card.locator(".report-card-value")).to_have_text("1")
    expect(by_department.get_by_role("button", name="Choose Geometry")).to_be_visible()
    page.get_by_role("button", name="Save as a bookmark").click()
    page.get_by_label("Bookmark name").fill("Just Algebra")
    page.get_by_role("button", name="Add bookmark").click()
    page.get_by_role("button", name="Clear all").click()
    expect(card.locator(".report-card-value")).to_have_text("4")
    page.get_by_label("Bookmarks").select_option(label="Just Algebra")
    expect(card.locator(".report-card-value")).to_have_text("1")

    # Going down to its people, and up again; or to the department's page, with the choice carried over
    page.get_by_role("button", name="Show by person").click()
    expect(visual(page, "Median score by person").get_by_role("button", name="Choose Keti Algebra")).to_be_visible()
    page.get_by_role("button", name="Back up").click()
    by_department.get_by_role("button", name="Choose Algebra").focus()
    page.keyboard.press("Enter")
    page.get_by_role("button", name="Open Department").click()
    expect(visual(page, "People").locator(".report-card-value")).to_have_text("3")

    # Saved, and still there; others see it once it's published, with their own people
    page.get_by_role("button", name="Save", exact=True).click()
    expect(page.locator(".report-state")).to_have_text("Saved. Only you see it.")
    expect(visual(page, "People").locator(".report-card-value")).to_have_text("3")  # what was chosen stays
    coordinator = google_sign_in(*ANA)
    coordinator.goto("/admin/statistics")
    expect(coordinator.get_by_label("Open a report").locator("option", has_text="Year in numbers")).to_have_count(0)
    page.get_by_role("button", name="Publish", exact=True).click()
    expect(page.locator(".report-state")).to_have_text("Published")
    page.reload()
    page.get_by_role("tab", name="Mine").click()
    expect(visual(page, "150 points or more").locator(".report-card-value")).to_have_text("4")

    coordinator.reload()
    picker = coordinator.get_by_label("Open a report")
    picker.select_option(label=picker.locator("option", has_text="Year in numbers").text_content())
    expect(visual(coordinator, "People").locator(".report-card-value")).to_have_text("3")
    expect(coordinator.get_by_role("button", name="Edit", exact=True)).to_have_count(0)
    # Their own copy is theirs to change
    coordinator.get_by_role("button", name="Make my own copy").click()
    coordinator.get_by_role("button", name="Save", exact=True).click()
    expect(coordinator.locator(".report-state")).to_have_text("Saved. Only you see it.")
    coordinator.get_by_role("button", name="Delete this report").click()
    coordinator.get_by_role("button", name="Delete report").click()

    # A colour for the report, and for one block
    page.get_by_role("button", name="Edit", exact=True).click()
    page.get_by_role("group", name="Chart colour").get_by_text("green").click(force=True)
    expect(visual(page, "Median score by department").locator(".chart-colour-green")).to_have_count(1)
    visual(page, "Median score by department").get_by_role("button", name="Edit Median score by department").click()
    page.get_by_role("group", name="Colour of this block").get_by_text("violet").click(force=True)
    bar = visual(page, "Median score by department").locator(".chart-colour-violet .chart-bar").first
    assert bar.evaluate("e => getComputedStyle(e).fill") == "rgb(106, 76, 226)"

    # In Georgian: the report's words change, what people wrote doesn't, and choosing still works
    page.get_by_label("Report language").select_option(label="ქართული")
    in_georgian = visual(page, "ქულის მედიანა (დეპარტამენტი)")
    expect(in_georgian).to_contain_text("ქულის მედიანა")
    expect(in_georgian.locator(".chart-axis-title")).to_have_text("ქულის მედიანა")
    expect(visual(page, "150 points or more")).to_be_visible()
    in_georgian.get_by_role("button", name="აირჩიეთ: Algebra").click()
    expect(visual(page, "150 points or more").locator(".report-card-value")).to_have_text("1")
    page.get_by_role("button", name="Clear all").click()
    with page.expect_download() as download:
        page.get_by_role("button", name="Excel", exact=True).click()
    download.value.save_as(tmp_path / "ka.xlsx")
    assert ["დეპარტამენტი", "ქულის მედიანა"] in read_xlsx(tmp_path / "ka.xlsx")["5. Mine"]
    page.get_by_label("Report language").select_option(label="English")
    expect(visual(page, "Median score by department").locator(".chart-axis-title")).to_have_text("Median score")
    page.get_by_role("button", name="Save", exact=True).click()
    page.get_by_role("button", name="Look at it").click()

    # Excel: a sheet per page; PDF: every page, caught here instead of the print dialog
    with page.expect_download() as download:
        page.get_by_role("button", name="Excel", exact=True).click()
    saved = tmp_path / "year.xlsx"
    download.value.save_as(saved)
    sheets = read_xlsx(saved)
    assert list(sheets) == ["About", "1. University", "2. Faculty", "3. Department", "4. Person", "5. Mine"]
    assert ["150 points or more", "4"] in sheets["5. Mine"]
    page.evaluate("""() => { window.__printed = []; window.print = () => {
        window.__printed.push(document.querySelector('.stats-report')?.innerText ?? '') } }""")
    page.get_by_role("button", name="PDF", exact=True).click()
    page.wait_for_function("() => window.__printed.length === 1")
    printed = page.evaluate("() => window.__printed[0]")
    assert "Year in numbers" in printed and "150 points or more" in printed and "Working it out" not in printed
    page.evaluate("() => window.dispatchEvent(new Event('afterprint'))")

    # Leaving with unsaved changes asks first
    page.get_by_role("button", name="Edit", exact=True).click()
    page.get_by_label("Report name").fill("Another name")
    page.locator(".dashboard-sidebar").get_by_role("button", name="Dashboard").click()
    expect(page.get_by_role("alertdialog")).to_contain_text("Leave without saving?")
    page.get_by_role("button", name="Leave", exact=True).click()
    page.wait_for_url(f"{APP_URL}/home")
    page.goto("/admin/statistics")
    for name in ("Year in numbers (published)", "Faculty review (published)"):
        page.get_by_label("Open a report").select_option(label=name)
        page.get_by_role("button", name="Delete this report").click()
        page.get_by_role("button", name="Delete report").click()
        expect(page.get_by_text("Your report is empty")).to_be_visible()
