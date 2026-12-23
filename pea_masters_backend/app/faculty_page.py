"""The person's page on the university's faculty site (faculty.iliauni.edu.ge), read so they can fill their profile
from it instead of typing it again. Nothing is saved here: the page's contents go back to the person, who chooses what
to add (src/Pages/Profile/sections/FacultyImportSheet.tsx), and only into empty parts of their profile.

The site is WordPress: its own search finds the page by surname, and a page counts as the person's only when the email
on it is their PEA email. Each page has a Georgian and an English version; both are read. Pages and searches are kept
for a day (app/lookups.py), so opening the import again doesn't ask the site again."""

import logging
import re
import unicodedata
from datetime import timedelta
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.sessions import current_user
from app.config import settings
from app.db import get_db
from app.errors import problem
from app.lookups import cached
from app.models import User
from app.profiles import PHOTO_MAX_BYTES, ProfileOut, normalized_photo, store_photo

router = APIRouter(tags=["faculty page"])
log = logging.getLogger(__name__)

TIMEOUT = httpx.Timeout(15.0, connect=5.0)
KEPT_FOR = timedelta(days=1)
MAX_CANDIDATES = 8  # pages opened to find the one with the person's email
PAGE_PATH = re.compile(r"^/(en/)?[a-z_]+_faculty/[^/?#]+/?$")
GEORGIAN = re.compile(r"[\u10a0-\u10ff]")
LATIN = re.compile(r"[A-Za-z]")


def user_agent() -> str:
    return f"PEA/1.0 (Ilia State University staff portal; {settings.public_url})"


def site() -> str:
    return settings.faculty_site_url.rstrip("/")


def on_site(url: str) -> bool:
    parts, home = urlsplit(url), urlsplit(site())
    return parts.scheme == home.scheme and parts.netloc == home.netloc


def page_url(url: str) -> str | None:
    """The address in its canonical form when it's a profile page on the faculty site, otherwise None"""
    url = url.strip()
    if not on_site(url):
        return None
    path = urlsplit(url).path
    if not path.endswith("/"):
        path += "/"
    return f"{site()}{path}" if PAGE_PATH.match(path) else None


def georgian(text: str) -> bool:
    """Mostly Georgian letters: an "English" page that wasn't translated says so"""
    ka, latin = len(GEORGIAN.findall(text)), len(LATIN.findall(text))
    return ka > latin


# --- reading a page --------------------------------------------------------------------------------

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
SKIPPED = {"script", "style", "svg", "noscript"}
BLOCKS = {"p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "div", "td", "tr", "ul", "ol", "table", "blockquote"}
HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}


class Node:
    __slots__ = ("tag", "attrs", "parent", "children")

    def __init__(self, tag: str, attrs: list[tuple[str, str | None]], parent: "Node | None"):
        self.tag, self.parent = tag, parent
        self.attrs = {key: value or "" for key, value in attrs}
        self.children: list[Node | str] = []

    def has_class(self, name: str) -> bool:
        return name in self.attrs.get("class", "").split()

    def walk(self):
        for child in self.children:
            if isinstance(child, Node):
                yield child
                yield from child.walk()

    def first(self, test) -> "Node | None":
        return next((node for node in self.walk() if test(node)), None)

    def text(self) -> str:
        """The text, with a line break for every <br> and block element"""
        out: list[str] = []
        for child in self.children:
            if isinstance(child, str):
                out.append(child)
            elif child.tag == "br":
                out.append("\n")
            elif child.tag in BLOCKS:
                out.append(f"\n{child.text()}\n")
            else:
                out.append(child.text())
        return "".join(out)


class TreeBuilder(HTMLParser):
    """A forgiving tree of the page, enough to find the parts by their class names"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root", [], None)
        self.at = self.root
        self.skipping = 0

    def handle_starttag(self, tag, attrs):
        if tag in SKIPPED:
            self.skipping += 1
        if self.skipping:
            return
        node = Node(tag, attrs, self.at)
        self.at.children.append(node)
        if tag not in VOID:
            self.at = node

    def handle_startendtag(self, tag, attrs):
        if not self.skipping and tag not in SKIPPED:
            self.at.children.append(Node(tag, attrs, self.at))

    def handle_endtag(self, tag):
        if tag in SKIPPED:
            self.skipping = max(0, self.skipping - 1)
            return
        if self.skipping or tag in VOID:
            return
        node = self.at
        while node is not self.root and node.tag != tag:
            node = node.parent
        if node is not self.root:
            self.at = node.parent

    def handle_data(self, data):
        if not self.skipping:
            self.at.children.append(data)


def tidy(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text).split())


def lines_of(node: Node) -> list[tuple[bool, str]]:
    """(is a heading, text) for each line of a tab, in order"""
    out: list[tuple[bool, str]] = []

    def visit(at: Node):
        for child in at.children:
            if isinstance(child, str):
                continue
            if child.tag in HEADINGS:
                if line := tidy(child.text()):
                    out.append((True, line))
            elif child.tag in ("p", "li", "td"):
                for line in child.text().split("\n"):
                    if line := tidy(line):
                        out.append((False, line))
            else:
                visit(child)

    visit(node)
    return out


class Tab(BaseModel):
    title: str
    lines: list[tuple[bool, str]]
    links: list[str]


class ParsedPage(BaseModel):
    url: str
    language: str  # "ka" or "en", from the page's <html lang>
    alternates: dict[str, str]  # language → address of the same page in that language
    name: str | None
    position: str | None
    email: str | None
    photo_url: str | None
    cv_url: str | None
    tabs: list[Tab]


def parse_page(url: str, html: str) -> ParsedPage:
    builder = TreeBuilder()
    builder.feed(html)
    root = builder.root
    lang = (root.first(lambda n: n.tag == "html") or Node("html", [], None)).attrs.get("lang", "ka")
    alternates = {}
    for link in (n for n in root.walk() if n.tag == "link" and n.attrs.get("rel") == "alternate"):
        code, href = link.attrs.get("hreflang", "")[:2], link.attrs.get("href", "")
        if code in ("ka", "en") and page_url(href):
            alternates[code] = page_url(href)
    image = root.first(lambda n: n.has_class("elementor-widget-theme-post-featured-image"))
    photo = image.first(lambda n: n.tag == "img") if image else None
    texts = [tidy(n.text()) for n in root.walk() if n.has_class("elementor-icon-list-text")]
    email = next((text.lower() for text in texts if re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", text, re.I)), None)
    cv = root.first(lambda n: n.tag == "a" and n.attrs.get("href", "").lower().endswith(".pdf")
                    and n.first(lambda c: c.has_class("e-far-file-pdf") or c.has_class("elementor-icon-list-text")))
    heading = root.first(lambda n: n.tag == "h2" and n.has_class("elementor-heading-title"))
    tabs_widget = root.first(lambda n: n.has_class("e-n-tabs"))
    inside_tabs = {id(n) for n in tabs_widget.walk()} if tabs_widget else set()
    position = next((tidy(n.text()) for n in root.walk()
                     if n.has_class("jet-listing-dynamic-field__content") and id(n) not in inside_tabs), None)
    tabs: list[Tab] = []
    if tabs_widget:
        titles = [tidy(n.text()) for n in tabs_widget.walk() if n.has_class("e-n-tab-title")]
        panels = [n for n in tabs_widget.walk() if n.attrs.get("role") == "tabpanel"]
        for title, panel in zip(titles, panels, strict=False):
            links = [a.attrs["href"] for a in panel.walk()
                     if a.tag == "a" and a.attrs.get("href", "").startswith("http")]
            tabs.append(Tab(title=title, lines=lines_of(panel), links=links))
    photo_src = photo.attrs.get("src") if photo else None
    return ParsedPage(
        url=url, language="en" if lang.lower().startswith("en") else "ka", alternates=alternates,
        name=tidy(heading.text()) if heading else None, position=position or None, email=email,
        photo_url=photo_src if photo_src and on_site(photo_src) else None,
        cv_url=cv.attrs["href"] if cv and on_site(cv.attrs["href"]) else None, tabs=tabs)


# --- what the page says, as profile parts ----------------------------------------------------------

INTERESTS_HEADING = re.compile(r"ინტერეს|interest", re.I)
CURRENT_HEADING = re.compile(r"მიმდინარე|current", re.I)
CATALOGUE_HEADING = re.compile(r"კატალოგ|catalog", re.I)
NUMBERING = re.compile(r"^\s*(\[\d+\]|\d+[.)]|[•●▪◦\-–])\s*")
# Lines in a course table that only say when or for whom: years, levels, "from the academic year"
COURSE_DETAIL = re.compile(
    r"\d{4}(\s*[-–/]\s*\d{2,4})?|წ\.|სასწავლო|წლიდან|წლის|სემესტრ\w*|საბაკალავრო|სამაგისტრო|სადოქტორო|სასერტიფიკატო|"
    r"ბაკალავრიატი|მაგისტრატურა|დოქტორანტურა|კურსი|bachelor\w*|master\w*|doctoral|phd|certificate|semester|"
    r"academic|year|from|course|[\s,;.:()\-–]+", re.I)


def tab(page: ParsedPage, index: int, pattern: str) -> Tab | None:
    """A tab by its title, or by where it stands (the site always has the same five, in the same order)"""
    found = next((t for t in page.tabs if re.search(pattern, t.title, re.I)), None)
    return found or (page.tabs[index] if len(page.tabs) > index else None)


def keywords(text: str) -> list[str]:
    parts = (part.strip(" .;,:\u00a0") for part in re.split(r"[;,•●\n]|\s-\s", text))
    return list(dict.fromkeys(part for part in parts if 2 <= len(part) <= 120))


def about(page: ParsedPage) -> tuple[list[str], list[str]]:
    """(biography paragraphs, research interests)"""
    found = tab(page, 0, r"შესახებ|about")
    if not found:
        return [], []
    biography, interests_text, in_interests = [], [], False
    for is_heading, line in found.lines:
        if is_heading:
            in_interests = bool(INTERESTS_HEADING.search(line))
            if not in_interests:
                biography.append(line)
            continue
        (interests_text if in_interests else biography).append(line)
    interests = keywords("\n".join(interests_text))
    # Some pages put the biography under the interests heading: sentences aren't keywords
    wordy = interests and sum(len(k.split()) for k in interests) / len(interests) > 8
    if interests_text and (len(" ".join(interests_text)) > 700 or not interests or wordy):
        biography, interests = biography + interests_text, []
    return biography, interests


def publications(page: ParsedPage) -> tuple[list[str], list[str]]:
    """(each listed publication as written, links to files with more of them)"""
    found = tab(page, 1, r"პუბლიკაც|publication")
    if not found:
        return [], []
    items: list[str] = []
    for is_heading, line in found.lines:
        bare = NUMBERING.sub("", line).strip()
        looks_like_heading = len(bare) < 60 and not re.search(r"\d{4}", bare)
        if is_heading or looks_like_heading or line.lstrip().startswith(("●", "•")) and len(bare) < 60:
            continue
        # "რჩეული პუბლიკაციები [1] ..." on one line: drop the heading in front of the first number
        bare = re.sub(r"^[^\[\]]{0,60}\[\d+\]\s*", "", bare) if re.search(r"\[\d+\]", line[:80]) else bare
        if len(bare) >= 25:
            items.append(bare)
    files = [link for link in found.links if link.lower().endswith(".pdf")]
    return list(dict.fromkeys(items)), files


def courses(page: ParsedPage) -> list[str]:
    """The courses listed as current (the catalogue is older, so it's left out)"""
    found = tab(page, 2, r"კურს|course")
    if not found:
        return []
    out, section = [], "current"
    for is_heading, line in found.lines:
        if is_heading:
            if CATALOGUE_HEADING.search(line):
                section = "catalogue"
            elif CURRENT_HEADING.search(line):
                section = "current"
            continue
        if section == "current":
            name = NUMBERING.sub("", line).strip(" ;,.")
            if len(COURSE_DETAIL.sub("", name)) < 3:
                continue  # "2020-2021 სასწავლო წლიდან", "საბაკალავრო-სამაგისტრო": about the course above
            if 2 <= len(name) <= 200:
                out.append(name)
    return list(dict.fromkeys(out))


class Localized(BaseModel):
    ka: str | None = None
    en: str | None = None


class LocalizedList(BaseModel):
    ka: list[str] = Field(default_factory=list)
    en: list[str] = Field(default_factory=list)


class FacultyPage(BaseModel):
    url: str  # the page that was read (Georgian when there is one)
    urls: Localized
    email: str | None
    name: Localized
    position: Localized
    photo_url: str | None
    cv_url: str | None
    biography: LocalizedList  # paragraphs
    interests: LocalizedList
    publications: list[str]  # as written on the page, one per item
    publication_files: list[str]  # links to PDFs with longer lists
    courses: LocalizedList


def combine(pages: dict[str, ParsedPage]) -> FacultyPage:
    """Both language versions as one. An "English" version written in Georgian adds nothing."""
    main = pages.get("ka") or pages["en"]
    out = FacultyPage(url=main.url, urls=Localized(), email=main.email, name=Localized(), position=Localized(),
                      photo_url=main.photo_url, cv_url=main.cv_url, biography=LocalizedList(),
                      interests=LocalizedList(), publications=[], publication_files=[], courses=LocalizedList())
    for code, page in pages.items():
        setattr(out.urls, code, page.url)
        out.email = out.email or page.email
        out.photo_url = out.photo_url or page.photo_url
        out.cv_url = out.cv_url or page.cv_url
        biography, interests = about(page)
        items, files = publications(page)
        texts = {"name": page.name, "position": page.position}
        lists = {"biography": biography, "interests": interests, "courses": courses(page)}
        # Each part goes under the language it's written in, whichever version of the page it's on
        for field, value in texts.items():
            if value:
                language = "ka" if georgian(value) else "en"
                if getattr(getattr(out, field), language) is None:
                    setattr(getattr(out, field), language, value)
        for field, values in lists.items():
            if values:
                language = "ka" if georgian(" ".join(values)) else "en"
                if not getattr(getattr(out, field), language):
                    setattr(getattr(out, field), language, values)
        if len(items) > len(out.publications):
            out.publications = items
        out.publication_files = list(dict.fromkeys(out.publication_files + files))
    return out


# --- talking to the site ---------------------------------------------------------------------------

def get(url: str, **params: Any) -> httpx.Response:
    # Redirects aren't followed: every address asked for is checked to be on the faculty site first
    response = httpx.get(url, params=params or None, timeout=TIMEOUT, follow_redirects=False,
                         headers={"User-Agent": user_agent()})
    response.raise_for_status()
    return response


def fetch_page(url: str) -> dict[str, Any] | None:
    response = httpx.get(url, timeout=TIMEOUT, follow_redirects=False, headers={"User-Agent": user_agent()})
    if response.status_code == 404:
        return None
    response.raise_for_status()
    return parse_page(url, response.text).model_dump()


def fetch_search(term: str) -> dict[str, Any] | None:
    """Profile pages whose title or text has the term (the site's own search, all schools at once)"""
    hits = get(f"{site()}/wp-json/wp/v2/search", search=term, subtype="any", per_page=20).json()
    urls = [page_url(hit.get("url", "")) for hit in hits if isinstance(hit, dict)]
    return {"urls": [url for url in dict.fromkeys(urls) if url]}


def read_page(db: Session, url: str) -> ParsedPage | None:
    record, _ = cached(db, "faculty_page", url, lambda: fetch_page(url), KEPT_FOR, KEPT_FOR)
    return ParsedPage.model_validate(record) if record else None


def search(db: Session, term: str) -> list[str]:
    record, _ = cached(db, "faculty_search", term.lower(), lambda: fetch_search(term), KEPT_FOR, KEPT_FOR)
    return (record or {}).get("urls", [])


def search_terms(user: User) -> list[str]:
    """Surnames to search for: from the PEA name, then from the email ("nino.beridze.1@..." → "beridze")"""
    terms = [user.family_name or "", (user.display_name or "").split(" ")[-1]]
    local = user.email.split("@")[0]
    terms += [part for part in re.split(r"[._\-\d]+", local) if len(part) >= 4][::-1][:1]
    return [term for term in dict.fromkeys(t.strip() for t in terms) if len(term) >= 3]


def both_versions(db: Session, page: ParsedPage) -> dict[str, ParsedPage]:
    pages = {page.language: page}
    for code, url in page.alternates.items():
        if code not in pages and url != page.url:
            other = read_page(db, url)
            if other:
                pages[code] = other
    return pages


def unreachable() -> Exception:
    return problem(status.HTTP_502_BAD_GATEWAY, "faculty_site_unreachable",
                   "The faculty site couldn't be reached. Try again later.")


@router.get("/api/v1/me/faculty-page", response_model=FacultyPage)
def my_faculty_page(url: str | None = Query(None, max_length=500), user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    """The person's faculty page, found by their surname and email, or the page at `url`. A page with someone else's
    email on it is never returned."""
    email = user.email.lower()
    try:
        if url:
            address = page_url(url)
            if not address:
                raise problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_a_faculty_page",
                              f"Paste the address of your page on {urlsplit(site()).netloc}.")
            page = read_page(db, address)
            if page is None:
                raise problem(status.HTTP_404_NOT_FOUND, "faculty_page_not_found", "There's no page at that address.")
            pages = both_versions(db, page)
            found_email = next((p.email for p in pages.values() if p.email), None)
            if found_email and found_email != email:
                raise problem(status.HTTP_403_FORBIDDEN, "not_your_faculty_page",
                              f"That page belongs to {found_email}, not to you.")
            return combine(pages)
        seen: set[str] = set()
        for term in search_terms(user):
            for address in search(db, term):
                if address in seen or len(seen) >= MAX_CANDIDATES:
                    continue
                seen.add(address)
                page = read_page(db, address)
                if page and page.email == email:
                    return combine(both_versions(db, page))
                if page:
                    seen.update(page.alternates.values())
    except httpx.HTTPError as error:
        log.warning("faculty site: %s", error)
        raise unreachable() from None
    raise problem(status.HTTP_404_NOT_FOUND, "faculty_page_not_found",
                  "No page with your email was found. Paste the address of your page.")


class PhotoIn(BaseModel):
    url: str = Field(max_length=500)


def faculty_photo(url: str) -> bytes:
    """The photo at this address on the faculty site, checked and re-encoded exactly like an uploaded photo. Only
    pictures uploaded to the faculty site are fetched."""
    if not on_site(url) or not urlsplit(url).path.startswith("/wp-content/uploads/"):
        raise problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_a_faculty_photo",
                      "Only photos from the faculty site can be used.")
    try:
        response = get(url)
    except httpx.HTTPError as error:
        log.warning("faculty photo: %s", error)
        raise unreachable() from None
    data = response.content[:PHOTO_MAX_BYTES + 1]
    if len(data) > PHOTO_MAX_BYTES:
        raise problem(status.HTTP_413_CONTENT_TOO_LARGE, "photo_too_large", "The photo must be 5 MB or smaller.")
    return normalized_photo(data)


@router.get("/api/v1/me/faculty-page/photo")
def preview_faculty_photo(url: str = Query(max_length=500), user: User = Depends(current_user)):
    """The photo for the import preview, sent through PEA: the site's security policy shows only its own images."""
    return Response(faculty_photo(url), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


@router.post("/api/v1/me/faculty-page/photo", response_model=ProfileOut)
def import_faculty_photo(body: PhotoIn, request: Request, user: User = Depends(current_user),
                         db: Session = Depends(get_db)):
    """Uses the photo from the person's faculty page as their profile photo."""
    name = urlsplit(body.url).path.rsplit("/", 1)[-1][:200] or "photo"
    return store_photo(db, user, faculty_photo(body.url), name, request, source="faculty")
