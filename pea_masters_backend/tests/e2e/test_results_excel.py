"""Excel downloads for coordinators: a period's results, one row per researcher (Administration → Evaluations), and
one person's evaluation (the review page). The files are opened and read here, to check what a coordinator gets.

Browser tests share one database and units can't be deleted, so this file must sort after test_people_page.py
(which expects a single faculty)."""

import re
import zipfile
from datetime import date, timedelta
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import Page, expect
from sqlalchemy import select

from app.db import SessionLocal
from app.evaluations import BUILT_IN_FORMS, built_in_structure
from app.models import Evaluation
from tests.e2e.conftest import APP_URL

FACULTY = "Faculty of Spreadsheets"
PERIOD = "Annual evaluation (Excel tests)"
KATE = ("kate.coordinator@iliauni.edu.ge", "Kate Coordinator")
LASHA = ("lasha.submitted@iliauni.edu.ge", "Lasha Submitted")
MARI = ("mari.draft@iliauni.edu.ge", "Mari Draft")
NIKA = ("nika.noform@iliauni.edu.ge", "Nika Noform")
ARTICLE = "isu-2-1"  # 2.1 Article in a journal with an impact factor above 0.5: 50 points

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}


def read_xlsx(path: Path) -> dict[str, list[list[str]]]:
    """Each sheet's rows as text, the way they show in Excel (enough for these checks; dates stay serial numbers)"""
    with zipfile.ZipFile(path) as book:
        def xml(name: str):
            return ElementTree.fromstring(book.read(name))
        shared = []
        if "xl/sharedStrings.xml" in book.namelist():
            shared = ["".join(t.text or "" for t in si.iter(f"{{{NS['m']}}}t"))
                      for si in xml("xl/sharedStrings.xml").findall("m:si", NS)]
        targets = {rel.get("Id"): rel.get("Target") for rel in xml("xl/_rels/workbook.xml.rels")}
        sheets = {}
        for sheet in xml("xl/workbook.xml").find("m:sheets", NS):
            target = targets[sheet.get(f"{{{NS['r']}}}id")].lstrip("/")
            rows = []
            for row in xml(target if target.startswith("xl/") else f"xl/{target}").iter(f"{{{NS['m']}}}row"):
                cells = {}
                for cell in row.findall("m:c", NS):
                    column = re.match(r"[A-Z]+", cell.get("r")).group(0)
                    index = sum((ord(c) - 64) * 26 ** i for i, c in enumerate(reversed(column))) - 1
                    value = cell.find("m:v", NS)
                    inline = cell.find("m:is/m:t", NS)
                    text = (shared[int(value.text)] if cell.get("t") == "s" and value is not None
                            else inline.text if inline is not None else value.text if value is not None else "")
                    cells[index] = text or ""
                rows.append([cells.get(i, "") for i in range(max(cells, default=-1) + 1)])
            sheets[sheet.get("name")] = rows
        return sheets


def ok(page: Page, method: str, path: str, **kwargs):
    response = page.request.fetch(f"{APP_URL}/api/v1{path}", method=method, **kwargs)
    assert response.ok, f"{method} {path}: {response.status} {response.text()}"
    return response.json()


def give_evaluation(org_id, period_id, user_id, sent_by) -> str:
    with SessionLocal() as db:
        existing = db.scalar(select(Evaluation.id).where(Evaluation.user_id == user_id,
                                                         Evaluation.period_id == period_id))
        if existing:
            return str(existing)
        isu = BUILT_IN_FORMS["isu-self-assessment"]
        evaluation = Evaluation(organization_id=org_id, period_id=period_id, user_id=user_id,
                                form_ref="isu-self-assessment", form_name=isu.name.en,
                                form_structure=built_in_structure(isu).model_dump(mode="json"), sent_by=sent_by)
        db.add(evaluation)
        db.commit()
        return str(evaluation.id)


def test_a_coordinator_downloads_results_and_one_evaluation(admin_page: Page, organization, google_sign_in, tmp_path):
    org = organization["org_id"]
    base = f"/orgs/{org}"
    faculty = ok(admin_page, "POST", f"{base}/units", data={"kind": "faculty", "name_en": FACULTY})["id"]
    department = ok(admin_page, "POST", f"{base}/units", data={"kind": "department", "name_en": "Exports",
                                                               "parent_id": faculty})["id"]

    def person(who, roles=("member",), coordinates=None):
        return ok(admin_page, "POST", f"{base}/people", data={"email": who[0], "display_name": who[1],
                  "roles": list(roles), "department_id": department, "coordinates_unit_id": coordinates})["id"]
    kate = person(KATE, ("coordinator", "member"), department)
    lasha, mari = person(LASHA), person(MARI)
    person(NIKA)
    today = date.today()
    period = ok(admin_page, "POST", f"{base}/evaluation-periods", data={
        "name": PERIOD, "starts_on": str(today - timedelta(days=5)), "ends_on": str(today + timedelta(days=30)),
        "publication_from": 2024, "publication_to": 2026})["id"]
    lasha_eval = give_evaluation(org, period, lasha, kate)
    give_evaluation(org, period, mari, kate)

    # Lasha sends two articles; Mari only starts (a draft stays private); Nika has no form
    researcher = google_sign_in(*LASHA)
    first = ok(researcher, "POST", f"/me/evaluations/{lasha_eval}/entries", data={
        "item_id": ARTICLE, "description": "Wheat genes, Nature Plants 2025", "detail": "doi:10.1038/x"})["id"]
    second = ok(researcher, "POST", f"/me/evaluations/{lasha_eval}/entries", data={
        "item_id": ARTICLE, "description": "Barley roots, Plant Cell 2024"})["id"]
    ok(researcher, "POST", f"/me/evaluations/{lasha_eval}/submit", data={"confirm": True})
    mari_page = google_sign_in(*MARI)
    mari_eval = ok(mari_page, "GET", "/me/evaluations")[0]["id"]
    ok(mari_page, "POST", f"/me/evaluations/{mari_eval}/entries", data={"item_id": ARTICLE, "description": "Draft"})

    # Kate approves one article and rejects the other
    page = google_sign_in(*KATE)
    ok(page, "PUT", f"{base}/evaluations/{lasha_eval}/entries/{first}/review", data={"decision": "approved"})
    ok(page, "PUT", f"{base}/evaluations/{lasha_eval}/entries/{second}/review",
       data={"decision": "rejected", "comment": "Not in an indexed journal."})

    # 1. The period's results, from Administration → Evaluations
    page.goto("/admin/evaluations")
    page.get_by_label("Evaluation period").select_option(label=f"{PERIOD} (open)")
    expect(page.get_by_role("cell", name=f"Select {LASHA[1]}")).to_be_visible()  # the period's list has loaded
    with page.expect_download() as download:
        page.get_by_role("button", name="Download results (Excel)").click()
    assert download.value.suggested_filename == f"PEA results - {PERIOD} - Your researchers.xlsx"
    results = tmp_path / "results.xlsx"
    download.value.save_as(results)
    book = read_xlsx(results)
    assert set(book) == {"Results", "About"}
    header, *rows = book["Results"]
    rows_by_name = {row[0]: dict(zip(header, row, strict=False)) for row in rows}
    assert set(rows_by_name) == {LASHA[1], MARI[1], NIKA[1]}  # Kate's researchers only
    lasha_row = rows_by_name[LASHA[1]]
    assert (lasha_row["Status"], lasha_row["Score (approved)"], lasha_row["Points claimed"]) == (
        "Waiting for review", "50", "100")
    counts = (lasha_row["Entries"], lasha_row["Approved"], lasha_row["Rejected"], lasha_row["Waiting"])
    assert counts == ("2", "1", "1", "0")
    assert lasha_row["II Research (approved)"] == "50" and lasha_row["Meets the total minimum"] == ""  # no minimum
    assert lasha_row["Department"] == "Exports" and lasha_row["Faculty"] == FACULTY
    assert (rows_by_name[MARI[1]]["Status"], rows_by_name[MARI[1]]["Score (approved)"]) == ("Not submitted yet", "")
    assert rows_by_name[NIKA[1]]["Status"] == "No form sent"
    assert any("Drafts stay private" in " ".join(row) for row in book["About"])

    # 2. Lasha's evaluation, from the review page
    page.goto(f"/admin/evaluations/{lasha_eval}?org={org}")
    expect(page.get_by_role("heading", name=LASHA[1], level=1)).to_be_visible()
    with page.expect_download() as download:
        page.get_by_role("button", name="Download (Excel)").click()
    assert download.value.suggested_filename == f"PEA evaluation - {LASHA[1]} - {PERIOD}.xlsx"
    one = tmp_path / "evaluation.xlsx"
    download.value.save_as(one)
    book = read_xlsx(one)
    assert set(book) == {"Summary", "Entries", "About"}
    summary = {row[0]: row[1] if len(row) > 1 else "" for row in book["Summary"] if row}
    assert (summary["Person"], summary["Email"], summary["Status"]) == (LASHA[1], LASHA[0], "Waiting for review")
    assert (summary["Score from approved entries"], summary["Total minimum"]) == ("50", "")
    entries = {row[3]: dict(zip(book["Entries"][0], row, strict=False)) for row in book["Entries"][1:]}
    article = entries["Barley roots, Plant Cell 2024"]
    assert (article["Item"], article["Points"], article["Decision"]) == ("2.1", "50", "Rejected")
    assert article["Coordinator's comment"] == "Not in an indexed journal."
    assert entries["Wheat genes, Nature Plants 2025"]["Decision"] == "Approved"
