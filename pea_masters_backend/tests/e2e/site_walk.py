"""Walks through PEA the way a visitor would: opens a page, follows its links, its sidebar menu and its tabs, and
records what goes wrong on the way (pages that fail, errors in the browser, failed requests) and what the accessibility
checker axe finds (https://github.com/dequelabs/axe-core, WCAG 2.1 A and AA rules).

It only looks: it follows links, sidebar menu items and tabs, and never presses any other button (no Save, Submit,
Deactivate or Sign out). Used by test_site_walk.py (local copy, every role) and test_live_site.py (the live site,
signed out).
"""

import re
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import Page

from tests.e2e.conftest import FRONTEND

AXE = FRONTEND / "node_modules" / "axe-core" / "axe.min.js"
WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
REPORTS = Path(__file__).parent / "site-walk"

# The same kind of page (one person's profile, one form) is checked a few times, not once per record
SAME_KIND = [(re.compile(p), name) for p, name in [
    (r"^/people/[^/]+$", "/people/:id"),
    (r"^/admin/evaluations/[^/]+$", "/admin/evaluations/:id"),
    (r"^/admin/evaluation-forms/[^/]+$", "/admin/evaluation-forms/:id"),
]]
PER_KIND = 3
SIDEBAR_LISTS = ["Researcher workspace", "Administration"]


@dataclass
class Visit:
    path: str
    heading: str = ""
    problems: list[str] = field(default_factory=list)
    accessibility: list[dict] = field(default_factory=list)


@dataclass
class Walk:
    name: str
    visits: list[Visit] = field(default_factory=list)

    @property
    def problems(self) -> list[str]:
        return [f"{visit.path}: {problem}" for visit in self.visits for problem in visit.problems]

    def violations(self, *impacts: str) -> list[str]:
        return [f"{visit.path}: [{item['impact']}] {item['id']}: {item['help']} "
                f"({item['nodes']}x, e.g. {item['target']})"
                for visit in self.visits for item in visit.accessibility if not impacts or item["impact"] in impacts]

    def write_report(self) -> Path:
        REPORTS.mkdir(exist_ok=True)
        lines = [f"# Site walk: {self.name}", "", f"{len(self.visits)} pages and tabs visited.", ""]
        for visit in self.visits:
            lines.append(f"## {visit.path}" + (f" ({visit.heading})" if visit.heading else ""))
            lines += [f"- PROBLEM: {problem}" for problem in visit.problems]
            lines += [f"- {item['impact']}: `{item['id']}` {item['help']} ({item['nodes']}x, e.g. `{item['target']}`)"
                      for item in visit.accessibility]
            if not visit.problems and not visit.accessibility:
                lines.append("- OK")
            lines.append("")
        path = REPORTS / f"{self.name}.md"
        path.write_text("\n".join(lines), encoding="utf-8")
        return path


def kind_of(path: str) -> str:
    for pattern, name in SAME_KIND:
        if pattern.match(path):
            return name
    return path


class Walker:
    def __init__(self, page: Page, origin: str, name: str, limit: int = 80):
        self.page, self.origin, self.limit = page, origin.rstrip("/"), limit
        self.walk = Walk(name)
        self.seen: set[str] = set()
        self.kinds: dict[str, int] = {}
        self.queue: list[str] = []
        self.events: list[str] = []
        self.sidebar_done = False
        page.on("console", self._console)
        page.on("pageerror", lambda error: self.events.append(f"script error: {str(error)[:300]}"))
        page.on("response", self._response)

    def _console(self, message) -> None:
        # "Failed to load resource" is the browser's own note for any refused request, including expected ones
        # (a signed-out visitor's "who am I?" answered 401); _response records the requests that really failed
        if message.type == "error" and not message.text.startswith("Failed to load resource"):
            self.events.append(f"browser console error: {message.text[:300]}")

    def _response(self, response) -> None:
        url = urlsplit(response.url)
        if f"{url.scheme}://{url.netloc}" != self.origin:
            return
        if response.status >= 500 or (response.status == 404 and url.path.startswith("/api/")):
            self.events.append(f"{response.request.method} {url.path} answered {response.status}")

    def _path(self, url: str) -> str | None:
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or f"{parts.scheme}://{parts.netloc}" != self.origin:
            return None
        if parts.path.startswith("/api/") or re.search(r"\.(pdf|png|jpe?g|svg|xlsx|zip)$", parts.path):
            return None
        return parts.path + (f"?{parts.query}" if parts.query else "")

    def _settle(self) -> str:
        """Waits for the page to draw: a main heading, or at least the app's content area"""
        self.page.wait_for_load_state("load")
        heading = self.page.locator("h1").first
        try:
            heading.wait_for(state="visible", timeout=8000)
        except PlaywrightError:
            return ""
        # Lists and details load after the heading: wait until requests stop and no "Loading…" is left, so their
        # links are there to follow (best effort: a page that keeps polling still gets checked)
        try:
            self.page.wait_for_load_state("networkidle", timeout=5000)
            self.page.get_by_role("status").filter(has_text="Loading").first.wait_for(state="hidden", timeout=5000)
        except PlaywrightError:
            pass
        self.page.wait_for_timeout(300)
        return heading.inner_text().strip()

    def _check(self, label: str, heading: str) -> None:
        visit = Visit(label, heading)
        if not heading:
            visit.problems.append("no main heading appeared (the page may be blank or broken)")
        if self.page.get_by_text(re.compile(r"^(Page not found|Something went wrong)", re.I)).count():
            visit.problems.append("shows an error page")
        visit.problems += self.events
        self.events.clear()
        visit.accessibility = self._axe()
        self.walk.visits.append(visit)

    def _axe(self) -> list[dict]:
        if not self.page.evaluate("() => typeof window.axe === 'object'"):
            self.page.evaluate(AXE.read_text(encoding="utf-8"))
        return self.page.evaluate(
            """async (tags) => (await axe.run(document, {runOnly: {type: 'tag', values: tags}})).violations
                 .map(v => ({id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
                             target: v.nodes.slice(0, 5).map(n => String(n.target)).join(' | ')}))""", WCAG)

    def _enqueue(self, path: str | None) -> None:
        if not path:
            return
        key = urlsplit(path).path
        if key in self.seen or path in self.queue:
            return
        kind = kind_of(key)
        if self.kinds.get(kind, 0) >= PER_KIND:
            return
        self.kinds[kind] = self.kinds.get(kind, 0) + 1
        self.seen.add(key)
        self.queue.append(path)

    def _discover(self) -> None:
        for href in self.page.eval_on_selector_all("a[href]", "links => links.map(a => a.href)"):
            self._enqueue(self._path(href))
        # The sidebar menu: buttons that navigate. Each is clicked, its address noted, then back to this page.
        # The menu is the same on every page, so once per walk is enough.
        if self.sidebar_done:
            return
        self.sidebar_done = True
        here = self.page.url
        for list_name in SIDEBAR_LISTS:
            items = self.page.get_by_role("list", name=list_name).get_by_role("button")
            for index in range(items.count()):
                try:
                    items.nth(index).click(timeout=3000)
                    self.page.wait_for_load_state("load")
                    self._enqueue(self._path(self.page.url))
                except PlaywrightError:
                    continue
                finally:
                    if self.page.url != here:
                        self.page.goto(here)
                        self._settle()
        self.events.clear()  # visits made while noting addresses are checked properly when their turn comes

    def _tabs(self, path: str) -> None:
        tabs = self.page.get_by_role("tab")
        names = [tabs.nth(i).inner_text().strip() for i in range(tabs.count())]
        for name in names[1:]:  # the first tab is what the page already showed
            tab = self.page.get_by_role("tab", name=name, exact=True)
            if not tab.count():
                continue
            tab.first.click()
            self.page.wait_for_timeout(500)
            short = re.sub(r"[\s(0-9)]+$", "", name)  # "People (15)" → "People"
            self._check(f"{path} [tab: {short}]", self.page.locator("h1").first.inner_text().strip())
            for href in self.page.eval_on_selector_all("a[href]", "links => links.map(a => a.href)"):
                self._enqueue(self._path(href))

    def run(self, start: str) -> Walk:
        self._enqueue(start)
        while self.queue and len(self.walk.visits) < self.limit:
            path = self.queue.pop(0)
            self.page.goto(f"{self.origin}{path}")
            heading = self._settle()
            landed = self._path(self.page.url) or path
            label = path if urlsplit(landed).path == urlsplit(path).path else f"{path} → {landed}"
            self._check(label, heading)
            self._discover()  # before the tabs: the links of the tab the page opens with
            self._tabs(urlsplit(landed).path)
        return self.walk
