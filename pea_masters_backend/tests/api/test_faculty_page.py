"""Importing from the person's page on the faculty site (app/faculty_page.py), the citation-to-DOI match
(app/crossref.py) and the Teaching courses list. The faculty site and Crossref are never called: their fetch
functions are replaced. The pages below are made up, shaped like the real ones (WordPress + Elementor)."""

import io
import re

import httpx
import pytest
from PIL import Image

from app import crossref, faculty_page
from app.faculty_page import combine, page_url, parse_page
from tests.api.helpers import error_code
from tests.faculty_pages import profile_html

PAGE = "/api/v1/me/faculty-page"
SITE = "https://faculty.iliauni.edu.ge"
KA_URL = f"{SITE}/sas_faculty/nino-beridze/"
EN_URL = f"{SITE}/en/sas_faculty/beridze-nino/"


KA_HTML = profile_html(
    SITE, "ka-GE", EN_URL, "Nino.Beridze@iliauni.edu.ge", "ნინო ბერიძე",
    "ასოცირებული პროფესორი, ბოტანიკის მიმართულებით",
    "დაიცვა სადოქტორო დისერტაცია ბოტანიკაში.", "სამეცნიერო ინტერესის სფეროები",
    "ეთნობოტანიკა, მცენარეთა გენეტიკა; ხორბლის ჯიშები.",
    "რჩეული პუბლიკაციები<br />[1] N. Beridze, Wheat landraces of Georgia and their wild relatives, "
    "Crop Wild Relatives, Springer, 2021.<br />● წიგნები<br />[1] N. Beridze, A field guide to the flora "
    "of the Caucasus, Ilia State University Press, 2019.",
    "<h2>მიმდინარე სალექციო კურსები</h2><ul><li>ბოტანიკა (ENG);</li><li>მცენარეთა გენეტიკა</li>"
    "<li>2020-2021 სასწავლო წლიდან</li><li>ბოტანიკა (ENG);</li></ul>"
    "<h2>სალექციო კურსების კატალოგი</h2><p>ძველი კურსი, საბაკალავრო კურსი, 2019/20 წ.</p>")
EN_HTML = profile_html(
    SITE, "en-US", KA_URL, "nino.beridze@iliauni.edu.ge", "Nino Beridze", "Associate Professor of Botany",
    "Defended a PhD in botany.", "Scientific interests / research interest", "Ethnobotany, plant genetics",
    "Selected publications<br />[1] N. Beridze, Wheat landraces of Georgia, 2021.",
    "<h2>Current Courses</h2><ul><li>Botany</li></ul>")


def test_a_page_is_read_into_profile_parts():
    pages = {"ka": parse_page(KA_URL, KA_HTML), "en": parse_page(EN_URL, EN_HTML)}
    assert pages["ka"].alternates == {"en": EN_URL}
    assert pages["ka"].email == "nino.beridze@iliauni.edu.ge"
    found = combine(pages)
    assert (found.name.ka, found.name.en) == ("ნინო ბერიძე", "Nino Beridze")
    assert found.position.en == "Associate Professor of Botany"
    assert found.photo_url == f"{SITE}/wp-content/uploads/2020/04/beridze.png"
    assert found.cv_url == f"{SITE}/wp-content/uploads/2025/03/beridze-nino.pdf"
    assert found.biography.ka == ["დაიცვა სადოქტორო დისერტაცია ბოტანიკაში."]
    assert found.biography.en == ["Defended a PhD in botany."]
    assert found.interests.ka == ["ეთნობოტანიკა", "მცენარეთა გენეტიკა", "ხორბლის ჯიშები"]
    assert found.interests.en == ["Ethnobotany", "plant genetics"]
    # Headings, numbering and the "● books" line are left out; the longer list of the two languages is kept
    assert found.publications == [
        "N. Beridze, Wheat landraces of Georgia and their wild relatives, Crop Wild Relatives, Springer, 2021.",
        "N. Beridze, A field guide to the flora of the Caucasus, Ilia State University Press, 2019."]
    # Current courses only, once each, without the line about years, and not the old catalogue
    assert found.courses.ka == ["ბოტანიკა (ENG)", "მცენარეთა გენეტიკა"]
    assert found.courses.en == ["Botany"]


def test_an_untranslated_english_page_adds_nothing_twice():
    untranslated = KA_HTML.replace('lang="ka-GE"', 'lang="en-US"')
    found = combine({"ka": parse_page(KA_URL, KA_HTML), "en": parse_page(EN_URL, untranslated)})
    assert found.biography.en == [] and found.interests.en == [] and found.name.en is None


def test_a_biography_under_the_interests_heading_stays_a_biography():
    bio = ("Prof. Beridze is head of the department of botany and leads the national seed bank, "
           "and previously directed the botanical garden of the university for many years")
    html = EN_HTML.replace("Ethnobotany, plant genetics", bio)
    found = combine({"en": parse_page(EN_URL, html)})
    assert found.interests.en == []
    assert bio in " ".join(found.biography.en)


def test_only_profile_pages_on_the_faculty_site_are_accepted():
    assert page_url(f"{SITE}/sas_faculty/nino-beridze") == KA_URL
    assert page_url(EN_URL) == EN_URL
    for other in ("https://evil.example/sas_faculty/x/", f"{SITE}/wp-admin/", "http://faculty.iliauni.edu.ge/sas_faculty/x/",
                  f"{SITE}.evil.example/sas_faculty/x/", f"{SITE}/sas_faculty/x/../../wp-admin/"):
        assert page_url(other) is None, other


@pytest.fixture
def researcher(signed_in, make_user):
    user = make_user(email="nino.beridze@iliauni.edu.ge", status="active")
    return signed_in(user)


@pytest.fixture
def site(monkeypatch):
    calls: list[str] = []
    pages = {KA_URL: KA_HTML, EN_URL: EN_HTML}
    searches = {"beridze": [EN_URL, f"{SITE}/sas_faculty/other-beridze/"]}

    def fake_page(url):
        calls.append(url)
        return parse_page(url, pages[url]).model_dump() if url in pages else None

    def fake_search(term):
        calls.append(f"search:{term}")
        return {"urls": searches.get(term.lower(), [])}

    monkeypatch.setattr(faculty_page, "fetch_page", fake_page)
    monkeypatch.setattr(faculty_page, "fetch_search", fake_search)
    return type("Site", (), {"calls": calls, "pages": pages, "searches": searches})


def test_the_page_with_the_persons_email_is_found(researcher, site):
    response = researcher.get(PAGE)
    assert response.status_code == 200, response.text
    found = response.json()
    assert found["urls"] == {"ka": KA_URL, "en": EN_URL}
    assert found["interests"]["ka"][0] == "ეთნობოტანიკა"
    # Asked again: answered from what was kept, without asking the site
    before = len(site.calls)
    assert researcher.get(PAGE).status_code == 200
    assert len(site.calls) == before


def test_someone_elses_page_is_never_returned(researcher, site):
    for url in (KA_URL, EN_URL):
        site.pages[url] = re.sub("nino.beridze@", "nina.beridze@", site.pages[url], flags=re.I)
    response = researcher.get(PAGE)
    assert response.status_code == 404
    assert error_code(response) == "faculty_page_not_found"
    pasted = researcher.get(PAGE, params={"url": KA_URL})
    assert pasted.status_code == 403
    assert error_code(pasted) == "not_your_faculty_page"


def test_a_pasted_address_must_be_a_faculty_page(researcher, site):
    response = researcher.get(PAGE, params={"url": "https://example.com/sas_faculty/nino-beridze/"})
    assert response.status_code == 422
    assert error_code(response) == "not_a_faculty_page"
    assert researcher.get(PAGE, params={"url": KA_URL}).status_code == 200


def test_an_unreachable_site_is_said_so(researcher, site, monkeypatch):
    def down(term):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(faculty_page, "fetch_search", down)
    response = researcher.get(PAGE)
    assert response.status_code == 502
    assert error_code(response) == "faculty_site_unreachable"


def png(width=600, height=400) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), (140, 36, 51)).save(buffer, "PNG")
    return buffer.getvalue()


def test_the_faculty_photo_becomes_the_profile_photo(researcher, monkeypatch):
    asked: list[str] = []

    def fake_get(url, **params):
        asked.append(url)
        return httpx.Response(200, content=png(), request=httpx.Request("GET", url))

    monkeypatch.setattr(faculty_page, "get", fake_get)
    url = f"{SITE}/wp-content/uploads/2020/04/beridze.png"
    # The preview comes through PEA (the site's security policy shows only its own images), re-encoded
    preview = researcher.get(f"{PAGE}/photo", params={"url": url})
    assert preview.status_code == 200, preview.text
    assert preview.headers["content-type"] == "image/jpeg"
    assert Image.open(io.BytesIO(preview.content)).size == (512, 512)
    response = researcher.post(f"{PAGE}/photo", json={"url": url})
    assert response.status_code == 200, response.text
    assert response.json()["photo_url"]
    assert asked == [url, url]
    for other in ("https://example.com/wp-content/uploads/x.png", f"{SITE}/wp-admin/x.png"):
        refused = researcher.post(f"{PAGE}/photo", json={"url": other})
        assert refused.status_code == 422
        assert error_code(refused) == "not_a_faculty_photo"
        assert error_code(researcher.get(f"{PAGE}/photo", params={"url": other})) == "not_a_faculty_photo"
    assert asked == [url, url]


def test_a_citation_is_matched_only_when_its_title_is_there(researcher, monkeypatch):
    citation = "N. Beridze, Wheat landraces of Georgia and their wild relatives, Springer, 2021."
    assert crossref.close_enough("Wheat landraces of Georgia and their wild relatives", citation)
    assert not crossref.close_enough("Wheat genomes of Ethiopia", citation)
    calls: list[str] = []

    def fake_match(text):
        calls.append(text)
        return {"doi": "10.5555/wheat", "title": "Wheat landraces of Georgia and their wild relatives"}

    monkeypatch.setattr(crossref, "fetch_match", fake_match)
    first = researcher.get("/api/v1/crossref/match", params={"citation": citation}).json()
    assert first["doi"] == "10.5555/wheat"
    researcher.get("/api/v1/crossref/match", params={"citation": citation})
    assert len(calls) == 1  # kept


def test_courses_are_kept_when_only_interests_are_saved(researcher):
    saved = researcher.put("/api/v1/me/profile/teaching",
                           json={"interests": ["botany"], "courses": ["Botany", " Botany "]})
    assert saved.json()["courses"] == ["Botany"]
    researcher.put("/api/v1/me/profile/teaching", json={"interests": ["genetics"]})
    assert researcher.get("/api/v1/me/profile/teaching").json() == {"interests": ["genetics"], "courses": ["Botany"]}
