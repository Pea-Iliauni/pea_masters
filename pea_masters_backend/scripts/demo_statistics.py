"""Demo data for trying out Administration → Statistics on your own computer. NEVER for a server.

Adds two clearly marked demo faculties with five departments, a coordinator for each, 40 researchers with academic
positions, an open evaluation period, and the ISU form filled in by each researcher: some not started, some drafts,
most submitted; of those, some approved, some returned, the rest waiting, with a few rejected entries. Entries have
Web of Science checks (made up) and some research outputs.

Everything goes through PEA's own API, in this process, acting as your local Admin account and as each researcher, so
it's checked, scored and audited like real data. The demo people have made-up "demo." email addresses and can't sign
in (Google doesn't know them); you look at them as your own Admin account.

    uv run python -m scripts.demo_statistics                      # as the first Admin in the database
    uv run python -m scripts.demo_statistics --admin-email you@iliauni.edu.ge

    uv run python -m scripts.demo_statistics --earlier-period     # a year before, to compare the two periods

    uv run python -m scripts.demo_statistics --web-of-science     # made-up ResearcherIDs, documents and citations

Run the first two once: they stop if their data is already there. The last can be run again: the made-up numbers are
kept as if Web of Science had answered today, and asking it for them a day later finds nothing (0 documents).

It refuses to run unless DATABASE_URL points at this
computer.
"""

import argparse
import random
import sys
import uuid
from datetime import UTC, date, datetime, timedelta
from urllib.parse import urlsplit

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.auth.sessions import COOKIE_NAME, create_session
from app.config import settings
from app.db import SessionLocal
from app.main import app
from app.models import (
    Affiliation,
    Evaluation,
    EvaluationPeriod,
    Organization,
    OrganizationMembership,
    OrganizationUnit,
    RoleAssignment,
    User,
    WosAuthorSearch,
)
from app.wos import author_query

# Faculty -> [(department, how productive its people tend to be)]
STRUCTURE = {
    "Demo School of Natural Sciences": [("Physics (demo)", 1.35), ("Chemistry (demo)", 1.05), ("Biology (demo)", 0.95)],
    "Demo School of Arts and Sciences": [("History (demo)", 0.7), ("Linguistics (demo)", 0.85)],
}
RESEARCHERS_PER_DEPARTMENT = {"Physics (demo)": 9, "Chemistry (demo)": 8, "Biology (demo)": 8,
                              "History (demo)": 7, "Linguistics (demo)": 8}
POSITIONS = [("Professor", 1.35, 0.25), ("Associate Professor", 1.05, 0.4), ("Assistant Professor", 0.8, 0.35)]
PERIOD = "Annual evaluation 2026 (demo)"
EARLIER = "Annual evaluation 2025 (demo)"
FIRST = ["Nino", "Giorgi", "Mariam", "Luka", "Ana", "Davit", "Tamar", "Levan", "Eka", "Irakli", "Salome", "Nika",
         "Natia", "Zurab", "Maia", "Sandro", "Keti", "Lasha", "Tea", "Beka"]
LAST = ["Beridze", "Kapanadze", "Gelashvili", "Maisuradze", "Lomidze", "Tsiklauri", "Kvaratskhelia", "Japaridze",
        "Abashidze", "Chkheidze", "Gogoladze", "Mchedlishvili", "Nozadze", "Shengelia", "Tabatadze", "Khutsishvili"]
JOURNALS = ["Physical Review B", "Journal of Chemical Physics", "Plant Cell", "Speculum", "Journal of Linguistics",
            "Scientific Reports", "PLOS ONE", "Nature Communications"]


def refuse_unless_local() -> None:
    host = urlsplit(settings.database_url.replace("+psycopg", "")).hostname
    if settings.production or host not in ("127.0.0.1", "localhost", "::1"):
        sys.exit(f"Refusing: this is for a local database only (DATABASE_URL points at {host}).")


def ok(client: TestClient, method: str, path: str, json=None):
    response = client.request(method, f"/api/v1{path}", json=json)
    if response.status_code >= 400:
        sys.exit(f"{method} {path} failed: {response.status_code} {response.text}")
    return response.json() if response.content else None


def client_for(user_id) -> TestClient:
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user.status == "invited":
            user.status = "active"  # as if they had completed their first Google sign-in
        token, _ = create_session(db, user_id, None, "demo-statistics script")
        db.commit()
    client = TestClient(app)
    client.cookies.set(COOKIE_NAME, token)
    return client


def poisson(rng: random.Random, mean: float) -> int:
    """Knuth's method: fine for the small means used here"""
    limit, k, p = pow(2.718281828, -mean), 0, 1.0
    while True:
        p *= rng.random()
        if p <= limit:
            return k
        k += 1


def entries_for(rng: random.Random, productivity: float, n: int) -> list[dict]:
    """A plausible year's form: teaching every semester, research and service depending on productivity"""
    entries: list[dict] = []
    for semester in ("Autumn 2024", "Spring 2025", "Autumn 2025", "Spring 2026"):  # the ISU form covers two years
        entries.append({"item_id": "isu-1-1", "description": f"Courses taught, {semester}",
                        "detail": f"{rng.randint(1, 3)} courses",
                        "points": rng.choice([14, 16, 18, 20, 20, 22, 24, 28])})
    for _ in range(min(6, poisson(rng, 1.2))):
        entries.append({"item_id": "isu-1-4", "description": "Bachelor's thesis supervised"})
    if rng.random() < 0.2:
        entries.append({"item_id": "isu-1-3", "description": "Programme leadership"})
    for _ in range(min(3, poisson(rng, 0.5))):
        entries.append({"item_id": "isu-1-6", "description": "New course developed"})
    for i in range(min(6, poisson(rng, 1.7 * productivity))):
        doi = f"10.5555/demo.{n}.{i}"
        found = rng.random() < 0.85
        journal = rng.choice(JOURNALS)
        entries.append({"item_id": "isu-2-1", "description": f"Article {i + 1} in {journal}", "detail": f"doi:{doi}",
                        "wos": {"doi": doi, "found": found, "checkedAt": datetime.now(UTC).isoformat(),
                                "title": f"Demo article {i + 1}", "source": journal, "year": rng.choice([2024, 2025]),
                                "timesCited": int(rng.expovariate(1 / (8 * productivity))) if found else None,
                                "includesYou": True}})
    for _ in range(min(2, poisson(rng, 0.4 * productivity))):
        entries.append({"item_id": "isu-2-2", "description": "Article in an indexed journal (lower impact)"})
    for _ in range(min(4, poisson(rng, 1.0 * productivity))):
        entries.append({"item_id": "isu-2-10", "description": "International conference paper"})
    for _ in range(min(4, poisson(rng, 0.7 * productivity))):
        entries.append({"item_id": "isu-2-29", "description": "Talk at an international conference"})
    if rng.random() < 0.12 * productivity:
        entries.append({"item_id": "isu-2-17", "description": "Leading an international research grant"})
    if rng.random() < 0.3 * productivity:
        entries.append({"item_id": "isu-2-19", "description": "Leading a national research grant"})
    for _ in range(min(10, poisson(rng, 0.9 * productivity))):
        entries.append({"item_id": "isu-2-36", "description": "Master's thesis supervised"})
    for _ in range(min(5, poisson(rng, 1.5))):
        entries.append({"item_id": "isu-3-7", "description": "Professional development training attended"})
    if rng.random() < 0.3:
        entries.append({"item_id": "isu-3-8", "description": "Public lecture"})
    return entries


def earlier_period(staff: TestClient, org_id, rng: random.Random) -> None:
    """The year before, for most of the same demo researchers, a little less productive then"""
    base = f"/orgs/{org_id}"
    periods = ok(staff, "GET", f"{base}/evaluation-periods")
    started = next((p for p in periods if p["name"] == EARLIER), None)
    if started and started["status"] == "closed":
        sys.exit(f"“{EARLIER}” is already there; nothing was changed.")
    factors = {name: factor for departments in STRUCTURE.values() for name, factor in departments}
    with SessionLocal() as db:
        rows = db.execute(select(User.id, OrganizationUnit.name["en"].astext)
                            .join(OrganizationMembership, OrganizationMembership.user_id == User.id)
                            .join(Affiliation, Affiliation.membership_id == OrganizationMembership.id)
                            .join(OrganizationUnit, OrganizationUnit.id == Affiliation.unit_id)
                            .where(User.email.like("demo.researcher.%"), Affiliation.is_primary,
                                   OrganizationMembership.organization_id == org_id)
                            .order_by(User.email, Affiliation.starts_on, Affiliation.id)).all()
    people = list(dict((user_id, (user_id, name)) for user_id, name in rows).values())  # each once: places change
    if not people:
        sys.exit("Add the demo data first: uv run python -m scripts.demo_statistics")
    today = date.today()
    # A run that stopped halfway is finished
    period = started["id"] if started else ok(staff, "POST", f"{base}/evaluation-periods", {
        "name": EARLIER, "starts_on": str(today - timedelta(days=21)), "ends_on": str(today + timedelta(days=1)),
        "publication_from": 2023, "publication_to": 2025})["id"]
    chosen = [p for p in people if rng.random() < 0.9]  # the others joined later
    ok(staff, "POST", f"{base}/evaluation-periods/{period}/evaluations",
       {"form_id": "isu-self-assessment", "user_ids": [str(p[0]) for p in chosen]})
    for n, (user_id, department) in enumerate(chosen):
        researcher = client_for(user_id)
        sent = next(e for e in ok(researcher, "GET", "/me/evaluations") if e["period"]["id"] == period)
        if sent["state"] != "draft":
            continue
        evaluation = sent["id"]
        productivity = factors.get(department, 1) * 0.75 * rng.lognormvariate(0, 0.3)
        entries = [ok(researcher, "POST", f"/me/evaluations/{evaluation}/entries", entry)["id"]
                   for entry in entries_for(rng, productivity, 1000 + n)]
        ok(researcher, "POST", f"/me/evaluations/{evaluation}/submit", {"confirm": True})
        for entry in entries:
            ok(staff, "PUT", f"{base}/evaluations/{evaluation}/entries/{entry}/review", {"decision": "approved"})
        ok(staff, "POST", f"{base}/evaluations/{evaluation}/review", {"decision": "approved", "comment": None})
    # Forms can only be filled in while a period is open: moved to last year once they're done
    year = timedelta(days=365)
    with SessionLocal() as db:
        row = db.get(EvaluationPeriod, uuid.UUID(period))
        row.starts_on, row.ends_on = row.starts_on - year, row.ends_on - year
        for evaluation in db.scalars(select(Evaluation).where(
                Evaluation.period_id == row.id, Evaluation.submitted_at.is_not(None))):
            evaluation.submitted_at = evaluation.submitted_at - year - timedelta(days=rng.randint(0, 14))
        db.commit()
    print(f"  period “{EARLIER}”: {len(chosen)} approved")
    print("Done. Open Administration → Statistics → Compare periods.")


def web_of_science(staff: TestClient, org_id, rng: random.Random) -> None:
    """Most demo researchers get a made-up ResearcherID (they end in 1900, which no real one does) and documents that
    grow with the entries in their form, saved where real Web of Science answers are"""
    periods = {s["period"]["name"]: s for s in ok(staff, "GET", f"/orgs/{org_id}/statistics/sets")}
    if PERIOD not in periods:
        sys.exit("Add the demo data first; nothing was changed.")
    rows = {}
    for name in (PERIOD, EARLIER):
        if name in periods:
            for row in ok(staff, "POST", f"/orgs/{org_id}/statistics/dataset", {
                    "period_id": periods[name]["period"]["id"], "form_ref": "isu-self-assessment",
                    "include": "sent"})["rows"]:
                if row["email"].startswith("demo.researcher."):
                    rows.setdefault(row["person_id"], row)
    now, saved = datetime.now(UTC), 0
    with SessionLocal() as db:
        for n, (person_id, row) in enumerate(sorted(rows.items(), key=lambda item: item[1]["email"]), start=1):
            if rng.random() < 0.15:
                continue  # somebody without a ResearcherID
            identifier = f"DEM-{n:04d}-1900"
            ok(client_for(uuid.UUID(person_id)), "PUT", "/me/profile/identifiers", {"researcher_id": identifier})
            documents = [(rng.randint(2022, 2026), poisson(rng, 4 * rng.lognormvariate(0, 0.8)))
                         for _ in range(poisson(rng, 1 + 0.8 * (row.get("entries") or 0)))]
            for name in (PERIOD, EARLIER):
                if name not in periods:
                    continue
                p = periods[name]["period"]
                query = author_query({"researcher_id": identifier}, p["publication_from"], p["publication_to"])
                hits = [{"uid": f"DEMO:{n}-{i}", "title": f"Demo document {n}-{i}", "source": {"publishYear": year},
                         "citations": [{"db": "WOS", "count": cited}], "identifiers": {}}
                        for i, (year, cited) in enumerate(documents)
                        if p["publication_from"] <= year <= p["publication_to"]]
                values = {"total": len(hits), "hits": hits, "fetched_at": now}
                db.execute(insert(WosAuthorSearch).values(query=query, **values).on_conflict_do_update(
                    index_elements=[WosAuthorSearch.query], set_=values))
            saved += 1
        db.commit()
    print(f"  made-up Web of Science numbers for {saved} of {len(rows)} demo researchers")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--admin-email", help="Your Admin account (default: the first Admin found)")
    parser.add_argument("--seed", type=int, default=2026, help="Random seed: the same seed gives the same data")
    parser.add_argument("--earlier-period", action="store_true", help="Add the year before to the demo data")
    parser.add_argument("--web-of-science", action="store_true", help="Add made-up Web of Science numbers")
    args = parser.parse_args()
    refuse_unless_local()
    rng = random.Random(args.seed)

    with SessionLocal() as db:
        query = select(User, RoleAssignment.organization_id).join(RoleAssignment, RoleAssignment.user_id == User.id) \
            .where(RoleAssignment.role == "admin", RoleAssignment.organization_id.is_not(None))
        if args.admin_email:
            query = query.where(User.email == args.admin_email.lower())
        found = db.execute(query.order_by(User.created_at)).first()
        if found is None:
            sys.exit("No Admin found. Register yourself first: uv run python -m scripts.seed --email ...")
        admin, org_id = found
        if not (args.earlier_period or args.web_of_science) and db.scalar(select(OrganizationUnit.id).where(
                OrganizationUnit.organization_id == org_id,
                OrganizationUnit.name["en"].astext.in_(list(STRUCTURE)))):
            sys.exit("The demo data is already there; nothing was changed.")
        org_name = db.get(Organization, org_id).name.get("en")
    print(f"Adding demo data to {org_name}, acting as {admin.email}…")
    staff = client_for(admin.id)
    if args.web_of_science:
        web_of_science(staff, org_id, rng)
        ok(staff, "POST", "/auth/logout")
        return
    if args.earlier_period:
        earlier_period(staff, org_id, rng)
        ok(staff, "POST", "/auth/logout")
        return
    base = f"/orgs/{org_id}"

    positions = {p["name"]["en"]: p["id"] for p in ok(staff, "GET", f"{base}/positions")}
    for name, _, _ in POSITIONS:
        if name not in positions:
            positions[name] = ok(staff, "POST", f"{base}/positions", {"name_en": name})["id"]

    used_names: set[str] = set()

    def new_name() -> str:
        while True:
            name = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
            if name not in used_names:
                used_names.add(name)
                return name

    people = []  # (id, department, productivity)
    counter = 0
    for faculty_name, departments in STRUCTURE.items():
        faculty = ok(staff, "POST", f"{base}/units", {"kind": "faculty", "name_en": faculty_name})["id"]
        for department_name, factor in departments:
            department = ok(staff, "POST", f"{base}/units", {"kind": "department", "name_en": department_name,
                                                             "parent_id": faculty})["id"]
            coordinator = new_name()
            ok(staff, "POST", f"{base}/people", {
                "email": f"demo.coordinator.{department_name.split()[0].lower()}@iliauni.edu.ge",
                "display_name": coordinator, "roles": ["coordinator", "member"], "department_id": department,
                "coordinates_unit_id": department})
            for _ in range(RESEARCHERS_PER_DEPARTMENT[department_name]):
                counter += 1
                person = ok(staff, "POST", f"{base}/people", {
                    "email": f"demo.researcher.{counter:02d}@iliauni.edu.ge", "display_name": new_name(),
                    "roles": ["member"], "department_id": department})
                position, weight, _ = rng.choices(POSITIONS, weights=[p[2] for p in POSITIONS])[0]
                ok(staff, "PATCH", f"{base}/people/{person['id']}", {"position_id": positions[position]})
                productivity = factor * weight * rng.lognormvariate(0, 0.3)
                people.append((person["id"], department_name, productivity))
    departments = sum(len(d) for d in STRUCTURE.values())
    print(f"  {len(STRUCTURE)} faculties, {departments} departments, {len(people)} researchers")

    today = date.today()
    period = ok(staff, "POST", f"{base}/evaluation-periods", {
        "name": PERIOD, "starts_on": str(today - timedelta(days=21)), "ends_on": str(today + timedelta(days=21)),
        "publication_from": 2024, "publication_to": 2026})["id"]
    ok(staff, "POST", f"{base}/evaluation-periods/{period}/evaluations",
       {"form_id": "isu-self-assessment", "user_ids": [p[0] for p in people]})

    counts = {"not started": 0, "draft": 0, "waiting": 0, "returned": 0, "approved": 0}
    for n, (user_id, _, productivity) in enumerate(people):
        fate = rng.random()
        if fate < 0.07:
            counts["not started"] += 1
            continue
        researcher = client_for(user_id)
        evaluation = ok(researcher, "GET", "/me/evaluations")[0]["id"]
        entry_ids = [ok(researcher, "POST", f"/me/evaluations/{evaluation}/entries", entry)["id"]
                     for entry in entries_for(rng, productivity, n)]
        for i in range(rng.randint(0, 4)):
            ok(researcher, "POST", "/me/research-outputs", {
                "kind": "publication", "subtype": "Journal article", "title": f"Demo publication {n}-{i}",
                "year": rng.choice([2023, 2024, 2025, 2026]), "venue": rng.choice(JOURNALS)})
        if fate < 0.14:
            counts["draft"] += 1
            continue
        ok(researcher, "POST", f"/me/evaluations/{evaluation}/submit", {"confirm": True})

        # The coordinator's review (done here as the Admin)
        review = rng.random()
        decided = entry_ids if review < 0.5 else entry_ids[: rng.randint(0, len(entry_ids))]
        for entry in decided:
            if rng.random() < 0.08:
                ok(staff, "PUT", f"{base}/evaluations/{evaluation}/entries/{entry}/review",
                   {"decision": "rejected", "comment": "Demo: the evidence doesn't match the entry."})
            else:
                ok(staff, "PUT", f"{base}/evaluations/{evaluation}/entries/{entry}/review", {"decision": "approved"})
        if review < 0.5:
            ok(staff, "POST", f"{base}/evaluations/{evaluation}/review", {"decision": "approved", "comment": None})
            counts["approved"] += 1
        elif review < 0.65:
            ok(staff, "POST", f"{base}/evaluations/{evaluation}/review",
               {"decision": "returned", "comment": "Demo: please attach the missing evidence."})
            counts["returned"] += 1
        else:
            counts["waiting"] += 1

    ok(staff, "POST", "/auth/logout")
    print(f"  period “{PERIOD}”: " + ", ".join(f"{v} {k}" for k, v in counts.items()))
    print("Done. Open Administration → Statistics and choose the demo period.")


if __name__ == "__main__":
    main()
