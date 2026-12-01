"""PEA walked through as each kind of user: an Admin, a department's Coordinator and a Researcher open every page they
can reach by links, the sidebar menu and tabs (tests/e2e/site_walk.py). Every page must draw without errors, and
pages must pass the accessibility checker's serious and critical WCAG 2.1 rules. A full report per role, including
minor accessibility findings, is written to tests/e2e/site-walk/.

The walk only follows links, menu items and tabs; it never saves, submits or deactivates anything.
"""

import pytest
from playwright.sync_api import Page

from tests.e2e.conftest import APP_URL
from tests.e2e.site_walk import Walker

FACULTY = "Faculty of Walking Studies"
DEPARTMENT = "Site Walking"
COORDINATOR = ("walk.coordinator@iliauni.edu.ge", "Wanda Coordinator")
RESEARCHER = ("walk.researcher@iliauni.edu.ge", "Rezo Researcher")
STAFF_PAGES = ["/admin/people/import", "/admin/evaluations", "/admin/evaluation-forms"]
_people_ready: list[bool] = []


def api(page: Page, method: str, path: str, data=None):
    response = page.request.fetch(f"{APP_URL}/api/v1{path}", method=method, data=data)
    assert response.ok, f"{method} {path}: {response.status} {response.text()}"
    return response.json()


def set_up_people(admin: Page, org_id) -> None:
    """A faculty and department with a Coordinator and a Researcher, made the way an Admin would"""
    if _people_ready:
        return
    base = f"/orgs/{org_id}"
    faculty = api(admin, "POST", f"{base}/units", {"kind": "faculty", "name_en": FACULTY})
    department = api(admin, "POST", f"{base}/units", {"kind": "department", "name_en": DEPARTMENT,
                                                       "parent_id": faculty["id"]})
    rows = [{"email": COORDINATOR[0], "display_name": COORDINATOR[1], "roles": ["coordinator", "member"],
             "department_id": department["id"]},
            {"email": RESEARCHER[0], "display_name": RESEARCHER[1], "roles": ["member"],
             "department_id": department["id"]}]
    result = api(admin, "POST", f"{base}/people/import", {"rows": rows, "save": True})
    assert result["registered"] == 2, result
    _people_ready.append(True)


def walk(page: Page, name: str, start: str = "/home", at_least: int = 5):
    result = Walker(page, APP_URL, name).run(start)
    report = result.write_report()
    serious = result.violations("serious", "critical")
    assert len(result.visits) >= at_least, f"only {len(result.visits)} pages were reached; see {report}"
    assert result.problems == [], "\n".join(result.problems + [f"(full report: {report})"])
    assert serious == [], "\n".join(serious + [f"(full report: {report})"])
    return result


@pytest.mark.parametrize("role", ["admin", "coordinator", "researcher"])
def test_every_page_works_for_each_role(role, admin_page: Page, google_sign_in, organization):
    set_up_people(admin_page, organization["org_id"])
    page = {"admin": lambda: admin_page,
            "coordinator": lambda: google_sign_in(*COORDINATOR),
            "researcher": lambda: google_sign_in(*RESEARCHER)}[role]()
    page.set_default_timeout(10_000)
    walk(page, role)


def test_signed_out_pages_work(browser, servers):
    context = browser.new_context(viewport={"width": 1400, "height": 900})
    try:
        walk(context.new_page(), "signed-out", start="/login", at_least=2)  # sign-in and privacy
    finally:
        context.close()


def test_researchers_are_sent_home_from_staff_pages(admin_page: Page, google_sign_in, organization):
    set_up_people(admin_page, organization["org_id"])
    page = google_sign_in(*RESEARCHER)
    for path in STAFF_PAGES:
        page.goto(path)
        page.wait_for_url(f"{APP_URL}/home", timeout=10_000)
