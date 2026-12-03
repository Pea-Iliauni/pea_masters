"""The live site as a visitor who isn't signed in sees it: the sign-in and privacy pages and every link from them work
and pass the accessibility checker, and every page behind sign-in sends the visitor to sign in instead.

Runs only when asked, against the address in PEA_LIVE_URL (it isn't part of the normal test run or CI):

    PEA_LIVE_URL=https://pea.iliauni.edu.ge uv run pytest tests/e2e/test_live_site.py

It only reads pages; it never signs in or submits anything.
"""

import os

import pytest

from tests.e2e.site_walk import Walker

LIVE = os.environ.get("PEA_LIVE_URL", "").rstrip("/")
pytestmark = pytest.mark.skipif(not LIVE, reason="set PEA_LIVE_URL to check the live site")

SIGNED_IN_PAGES = ["/home", "/profile", "/cv-builder", "/evaluation-form", "/settings", "/people",
                   "/admin/people/import", "/admin/evaluations", "/admin/evaluation-forms"]


@pytest.fixture
def visitor(browser):
    # bypass_csp: the accessibility checker is added to each page by the test; the site's own policy, rightly,
    # wouldn't allow that script (tests/e2e/test_security_headers.py checks the policy itself)
    context = browser.new_context(bypass_csp=True, viewport={"width": 1400, "height": 900})
    yield context.new_page()
    context.close()


def test_signed_out_pages_work_and_are_accessible(visitor):
    result = Walker(visitor, LIVE, "live-signed-out").run("/login")
    report = result.write_report()
    assert len(result.visits) >= 2, f"only {len(result.visits)} pages were reached; see {report}"
    assert result.problems == [], "\n".join(result.problems + [f"(full report: {report})"])
    serious = result.violations("serious", "critical")
    assert serious == [], "\n".join(serious + [f"(full report: {report})"])


def test_pages_behind_sign_in_send_visitors_to_sign_in(visitor):
    for path in SIGNED_IN_PAGES:
        visitor.goto(f"{LIVE}{path}")
        visitor.wait_for_url(f"{LIVE}/login**", timeout=15_000)
