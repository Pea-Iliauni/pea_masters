"""Statistics (Administration → Statistics): evaluation results analysed the way the EDA lecture sets out.

Everything starts from an evaluation set: a period, a form, and which evaluations count (approved only, submitted, or
every form sent). One row per person: their scores (total, per part, claimed), entries, timing, Web of Science checks
and research outputs, and their faculty, department and position on the period's deadline.

Who sees what: Admins everyone in the organization, Coordinators the Researchers they coordinate (the same people as
Administration → Evaluations, those who have left since a period they took part in, and themselves).
Drafts stay private: a form that wasn't submitted has no scores.

The statistics are computed here with NumPy and SciPy; the page only draws them. Every result carries its n, and
tests say in plain words what they found, with an effect size, and warn when a group is too small to rely on."""

import math
import re
import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from typing import Any, Literal

import numpy as np
from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, Field
from scipy import stats as sps
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import audit
from app.auth.sessions import client_ip
from app.authz import Action, Actor, authorize, get_actor, get_organization
from app.config import settings
from app.db import get_db
from app.errors import problem
from app.evaluation_reviews import sent_entries
from app.evaluations import Localized, PeriodOut, find_period, to_out
from app.models import (
    Affiliation,
    Evaluation,
    EvaluationPeriod,
    OrganizationMembership,
    OrganizationUnit,
    Position,
    Profile,
    ResearchOutput,
)
from app.sent_evaluations import active_evaluations, counted_people, name_of, scores_of, still_counts
from app.wos import author_query, saved_totals

router = APIRouter(prefix="/api/v1/orgs/{org_id}/statistics", tags=["statistics"])

Include = Literal["approved", "submitted", "sent"]
SMALL = 5  # below this, a group's statistics are shown with a warning
ALPHA = 0.05


# ---------- the evaluation set and its dataset ----------

class SetIn(BaseModel):
    period_id: uuid.UUID
    form_ref: str = Field(min_length=1, max_length=64)
    include: Include = "submitted"
    unit_ids: list[uuid.UUID] = Field(default_factory=list, max_length=200)  # faculties or departments; empty: all
    # Only these of the people one may see (a report's filters); none given: all of them
    person_ids: list[uuid.UUID] | None = Field(None, max_length=5000)


class Variable(BaseModel):
    key: str
    label: str
    kind: Literal["number", "category"]
    group: str
    note: str = ""
    source: str = ""  # where the value comes from: how far it can be trusted


SOURCES = {
    "claimed": "entered by the researcher", "entries": "entered by the researcher",
    "outputs": "the researcher's profile",
    "days_early": "recorded by PEA", "status": "recorded by PEA",
    "wos_indexed": "Web of Science, only for entries that were checked",
    "citations": "Web of Science, only for entries that were checked",
    **dict.fromkeys(("wos_documents", "wos_citations", "wos_h_index"),
                    "Web of Science, found by the ResearcherID or ORCID on the researcher's profile"),
    "faculty": "university records", "department": "university records", "position": "university records",
}  # everything else comes from the coordinator's review


@dataclass
class Dataset:
    period: EvaluationPeriod
    form_name: Localized | None
    total_minimum: float | None
    parts: list[dict[str, Any]]
    items: dict[str, dict[str, Any]]  # item id -> {code, name, part}
    variables: list[Variable]
    rows: list[dict[str, Any]]  # person_id, name, email, then the variables
    entries: list[dict[str, Any]]  # every sent entry with its person: item-level views
    names_ka: dict[str, str] = field(default_factory=dict)  # English name -> Georgian: units, positions, the form
    # person_id -> their Web of Science search (None: no ResearcherID or ORCID) and when it was last made
    wos: dict[str, tuple[str | None, datetime | None]] = field(default_factory=dict)


STATUS_ORDER = ["Not submitted yet", "Waiting for review", "Being updated", "Returned", "Approved"]


def status_of(evaluation: Evaluation) -> str:
    if evaluation.review_state == "approved":
        return "Approved"
    if evaluation.review_state == "returned":
        return "Returned"
    if evaluation.state == "updating":
        return "Being updated"
    return "Waiting for review" if evaluation.submitted_at else "Not submitted yet"


def counts_for(include: Include, evaluation: Evaluation) -> bool:
    if include == "approved":
        return evaluation.review_state == "approved"
    if include == "submitted":
        return evaluation.submitted_at is not None
    return True


def places_on(db: Session, org_id: uuid.UUID, user_ids: list[uuid.UUID], day: date):
    """Each person's primary department and position on this day (or now, if they joined later)"""
    rows = db.execute(
        select(OrganizationMembership.user_id, Affiliation.unit_id, Affiliation.position_id, Affiliation.starts_on)
        .join(Affiliation, Affiliation.membership_id == OrganizationMembership.id)
        .where(OrganizationMembership.organization_id == org_id, OrganizationMembership.user_id.in_(user_ids),
               Affiliation.is_primary, or_(Affiliation.ends_on.is_(None), Affiliation.ends_on >= day))
        .order_by(Affiliation.starts_on)).all()
    places: dict[uuid.UUID, tuple[uuid.UUID, uuid.UUID | None]] = {}
    for user_id, unit_id, position_id, starts_on in rows:
        if user_id not in places or starts_on <= day:  # the one held on the day wins over a later one
            places[user_id] = (unit_id, position_id)
    return places


def build_dataset(db: Session, org_id: uuid.UUID, actor: Actor, role: str, body: SetIn) -> Dataset:
    period = find_period(db, org_id, body.period_id)
    people, left = counted_people(db, org_id, actor, role)
    sent = {user_id: e for user_id, e in active_evaluations(db, period.id, [p.id for p in people]).items()
            if e.form_ref == body.form_ref and still_counts(e, period, left)}
    units = {u.id: u for u in db.scalars(select(OrganizationUnit).where(OrganizationUnit.organization_id == org_id))}
    positions = {p.id: p for p in db.scalars(select(Position).where(Position.organization_id == org_id))}
    places = places_on(db, org_id, list(sent), period.ends_on)
    outputs = dict(db.execute(
        select(ResearchOutput.user_id, func.count()).where(
            ResearchOutput.user_id.in_(list(sent)), ResearchOutput.year.between(period.publication_from,
                                                                                period.publication_to))
        .group_by(ResearchOutput.user_id)).all()) if sent else {}

    # Web of Science: only what's saved already; app/statistics_wos.py asks for the rest
    searches = {user_id: author_query(dict(identifiers or {}), period.publication_from, period.publication_to)
                for user_id, identifiers in db.execute(select(Profile.user_id, Profile.identifiers).where(
                    Profile.user_id.in_(list(sent))))} if sent else {}
    totals = saved_totals(db, [q for q in searches.values() if q])
    wos: dict[str, tuple[str | None, datetime | None]] = {}

    # The form as sent (custom forms can change between sends: parts are joined by id)
    parts: dict[str, dict[str, Any]] = {}
    items: dict[str, dict[str, Any]] = {}
    total_minimum = None
    form_name = None
    names_ka = {n["en"]: n["ka"] for n in [u.name for u in units.values()] + [p.name for p in positions.values()]
                if n.get("en") and n.get("ka")}
    for evaluation in sent.values():
        form_name = form_name or name_of(evaluation)
        if form_name.ka:
            names_ka.setdefault(form_name.en, form_name.ka)
        total_minimum = evaluation.form_structure.get("total_minimum", total_minimum)
        for part in evaluation.form_structure["parts"]:
            for named in [part, *part["items"]]:
                if named["name"].get("ka"):
                    names_ka.setdefault(named["name"]["en"], named["name"]["ka"])
            parts.setdefault(part["id"], part)
            for item in part["items"]:
                items.setdefault(item["id"], {"code": item.get("code", ""), "name": item["name"]["en"],
                                              "part": part["id"]})

    variables = [
        Variable(key="score", label="Score (approved entries)", kind="number", group="Scores",
                 note="Approved entries, within the form's limits"),
        Variable(key="final_score", label="Final score", kind="number", group="Scores",
                 note="Set when the form is approved"),
        Variable(key="claimed", label="Points claimed", kind="number", group="Scores",
                 note="Every entry sent, approved or not, within the form's limits"),
        *[Variable(key=f"part:{pid}", label=f"{p.get('numeral', '')} {p['name']['en']}".strip(), kind="number",
                   group="Parts", note="Approved entries in this part") for pid, p in parts.items()],
        Variable(key="entries", label="Entries sent", kind="number", group="Entries"),
        Variable(key="approved", label="Entries approved", kind="number", group="Entries"),
        Variable(key="rejected", label="Entries rejected", kind="number", group="Entries"),
        Variable(key="rejection_rate", label="Rejection rate (%)", kind="number", group="Entries",
                 note="Rejected among the entries decided"),
        Variable(key="days_early", label="Days submitted before the deadline", kind="number", group="Timing"),
        Variable(key="wos_indexed", label="Entries indexed in Web of Science", kind="number", group="Research",
                 note="From the Web of Science check saved with each entry"),
        Variable(key="citations", label="Citations of those entries", kind="number", group="Research",
                 note="Web of Science citations at the time of the check"),
        Variable(key="outputs", label="Research outputs in the publication years", kind="number", group="Research",
                 note="Publications, datasets and software on the profile"),
        Variable(key="wos_documents", label="Web of Science documents", kind="number", group="Research",
                 note="Published in the period's publication years. Missing for people not checked yet, or without a "
                      "ResearcherID or ORCID"),
        Variable(key="wos_citations", label="Web of Science citations", kind="number", group="Research",
                 note="Of the documents from the publication years, up to the day they were checked"),
        Variable(key="wos_h_index", label="Web of Science h-index", kind="number", group="Research",
                 note="Of the documents from the publication years only, so it's lower than for a whole career"),
        Variable(key="faculty", label="Faculty", kind="category", group="Person"),
        Variable(key="department", label="Department", kind="category", group="Person"),
        Variable(key="position", label="Academic position", kind="category", group="Person"),
        Variable(key="status", label="Status", kind="category", group="Form"),
        Variable(key="meets_minimum", label="Meets the total minimum", kind="category", group="Form"),
        *[Variable(key=f"meets:{pid}", label=f"Meets the minimum of {p['name']['en']}", kind="category",
                   group="Form") for pid, p in parts.items() if p.get("min") is not None],
    ]

    for variable in variables:
        variable.source = SOURCES.get(variable.key, "the coordinator's review")

    rows: list[dict[str, Any]] = []
    entry_rows: list[dict[str, Any]] = []
    for person in people:
        evaluation = sent.get(person.id)
        if evaluation is None or not counts_for(body.include, evaluation):
            continue
        if body.person_ids is not None and person.id not in body.person_ids:
            continue
        unit_id, position_id = places.get(person.id, (None, None))
        unit = units.get(unit_id) if unit_id else None
        if unit is None and person.department:
            unit = units.get(person.department.id)
        faculty = units.get(unit.parent_id) if unit and unit.parent_id else None
        if body.unit_ids and not ((unit and unit.id in body.unit_ids) or (faculty and faculty.id in body.unit_ids)):
            continue
        position = positions.get(position_id) if position_id else None
        row: dict[str, Any] = {
            "person_id": str(person.id), "name": person.display_name, "email": person.email,
            "faculty": faculty.name.get("en") if faculty else "No faculty",
            "department": unit.name.get("en") if unit else "No department",
            "position": position.name.get("en") if position else "No position",
            "status": status_of(evaluation), "final_score": _num(evaluation.final_score),
            "outputs": outputs.get(person.id, 0),
        }
        query = searches.get(person.id)
        metrics, checked_at = totals.get(query, (None, None)) if query else (None, None)
        wos[row["person_id"]] = (query, checked_at)
        if metrics:
            row.update(wos_documents=metrics.documents, wos_citations=metrics.times_cited,
                       wos_h_index=metrics.h_index)
        if evaluation.submitted_at is not None:
            entries = sent_entries(evaluation)
            approved, part_scores = scores_of(evaluation.form_structure, entries, {"approved"})
            claimed, _ = scores_of(evaluation.form_structure, entries, {"draft", "submitted", "approved", "rejected"})
            statuses = Counter(e["status"] for e in entries)
            decided = statuses["approved"] + statuses["rejected"]
            deadline = evaluation.deadline_override or period.ends_on
            counted = row["final_score"] if row["final_score"] is not None else float(approved)
            checks = [e.get("wos") or {} for e in entries]
            row.update({
                "score": float(approved), "claimed": float(claimed), "entries": len(entries),
                "approved": statuses["approved"], "rejected": statuses["rejected"],
                "rejection_rate": round(100 * statuses["rejected"] / decided, 1) if decided else None,
                "days_early": (deadline - evaluation.submitted_at.date()).days,
                "wos_indexed": sum(1 for c in checks if c.get("found")),
                "citations": sum(int(c.get("timesCited") or 0) for c in checks if c.get("found")),
                "meets_minimum": None if total_minimum is None else ("Yes" if counted >= total_minimum else "No"),
            })
            for part, points in part_scores:
                row[f"part:{part['id']}"] = float(points)
                if part.get("min") is not None:
                    row[f"meets:{part['id']}"] = "Yes" if float(points) >= part["min"] else "No"
            for entry in entries:
                entry_rows.append({"person_id": row["person_id"], "name": row["name"], "item_id": entry["item_id"],
                                   "doi": doi_of(entry),
                                   "status": "submitted" if entry["status"] == "draft" else entry["status"]})
        rows.append(row)
    return Dataset(period=period, form_name=form_name, total_minimum=total_minimum, parts=list(parts.values()),
                   items=items, variables=variables, rows=rows, entries=entry_rows, names_ka=names_ka, wos=wos)


DOI = re.compile(r"10\.\d{4,9}/[^\s\"<>]+", re.IGNORECASE)


def doi_of(entry: dict[str, Any]) -> str | None:
    """The DOI an entry was checked with, or the one written in it"""
    found = (entry.get("wos") or {}).get("doi") or next(
        (m.group() for text in (entry.get("detail"), entry.get("description")) if (m := DOI.search(text or ""))), None)
    return found.rstrip(".,;)").lower() if found else None


TRANSFORMS = ("log", "z", "band", "cross")


def derive(data: Dataset, key: str) -> Variable:
    """The variable with this key. A transformed one ("log:citations", "cross:faculty|position") is worked out for
    this analysis only: nothing stored changes"""
    known = {v.key: v for v in data.variables}
    if key in known:
        return known[key]
    unknown = problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "unknown_variable", "Choose variables from the list.")
    how, _, rest = key.partition(":")
    if how not in TRANSFORMS:
        raise unknown
    parts = rest.split("|") if how == "cross" else [rest]
    if not all(p in known for p in parts):
        raise unknown
    first = known[parts[0]]
    if how == "cross":
        if len(parts) != 2 or parts[0] == parts[1] or any(known[p].kind != "category" for p in parts):
            raise unknown
        label, kind = f"{first.label} × {known[parts[1]].label}", "category"
        new = [f"{r[parts[0]]} · {r[parts[1]]}" if r.get(parts[0]) is not None and r.get(parts[1]) is not None else None
               for r in data.rows]
    else:
        if first.kind != "number":
            raise unknown
        values = numbers(data.rows, rest)
        kind = "number"
        if how == "log":
            if len(values) and values.min() < 0:
                raise problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "negative",
                              f"{first.label} has values below zero, which have no logarithm.")
            label = f"log(1 + {first.label})"

            def change(v: float) -> float:
                return math.log1p(v)
        elif how == "z":
            mean, sd = (values.mean(), values.std(ddof=1)) if len(values) > 1 else (0.0, 0.0)
            label = f"{first.label} (standardized)"

            def change(v: float) -> float:
                return (v - mean) / sd if sd else 0.0
        else:
            label, kind = f"{first.label} (bands)", "category"
            cuts = sorted(set(np.percentile(values, [25, 50, 75]).tolist())) if len(values) else []
            members: dict[int, list[float]] = defaultdict(list)
            for v in values:
                members[sum(v > c for c in cuts)].append(float(v))
            names = {b: f"{i}. {min(m):g}" + (f" to {max(m):g}" if max(m) > min(m) else "")
                     for i, (b, m) in enumerate(sorted(members.items()), start=1)}

            def change(v: float) -> str:
                return names[sum(v > c for c in cuts)]
        new = [None if r.get(rest) is None else change(r[rest]) for r in data.rows]
    for row, value in zip(data.rows, new, strict=True):
        row[key] = value
    variable = Variable(key=key, label=label, kind=kind, group=first.group, source=first.source)
    data.variables.append(variable)
    return variable


def _num(value: Any) -> float | None:
    return None if value is None else float(value)


# ---------- statistics ----------

def _round(value: Any, digits: int = 3) -> float | None:
    if value is None:
        return None
    value = float(value)
    return None if math.isnan(value) or math.isinf(value) else round(value, digits)


def p_text(p: float | None) -> str:
    if p is None:
        return "p not available"
    return "p < 0.001" if p < 0.001 else f"p = {p:.3f}"


def numbers(rows: list[dict[str, Any]], key: str) -> np.ndarray:
    return np.array([r[key] for r in rows if r.get(key) is not None], dtype=float)


def box_of(values: np.ndarray) -> dict[str, Any]:
    q1, median, q3 = np.percentile(values, [25, 50, 75])
    iqr = q3 - q1
    low, high = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    inside = values[(values >= low) & (values <= high)]
    return {"min": _round(inside.min()), "q1": _round(q1), "median": _round(median), "q3": _round(q3),
            "max": _round(inside.max()), "outliers": [_round(v) for v in values[(values < low) | (values > high)]]}


def histogram_of(values: np.ndarray) -> list[dict[str, float]]:
    if values.min() == values.max():
        return [{"from": _round(values.min() - 0.5), "to": _round(values.max() + 0.5), "count": int(len(values))}]
    bins = min(30, max(5, int(np.ceil(np.log2(len(values)) + 1))))  # Sturges, within 5 to 30
    counts, edges = np.histogram(values, bins=bins)
    return [{"from": _round(edges[i]), "to": _round(edges[i + 1]), "count": int(counts[i])} for i in range(len(counts))]


def outside_the_others(values: np.ndarray, value: float) -> bool:
    """Whether the others' values would make this one a surprise (outside their 99% prediction interval)"""
    if len(values) < 6:
        return False
    others = np.delete(values, int(np.argmax(values == value)))
    spread = others.std(ddof=1)
    reach = sps.t.ppf(0.995, len(others) - 1) * spread * math.sqrt(1 + 1 / len(others))
    return bool(spread > 0 and abs(value - others.mean()) > reach)


def describe(rows: list[dict[str, Any]], key: str) -> dict[str, Any]:
    """The univariate summary of one number: centre, spread, shape, outliers, with plots' data"""
    values = numbers(rows, key)
    n, missing = len(values), sum(1 for r in rows if r.get(key) is None)
    out: dict[str, Any] = {"n": n, "missing": missing, "warnings": []}
    if n == 0:
        out["warnings"].append("No values to describe.")
        return out
    q1, median, q3 = np.percentile(values, [25, 50, 75])
    mean = values.mean()
    sd = values.std(ddof=1) if n > 1 else 0.0
    modes = Counter(values.tolist()).most_common()
    top = modes[0][1]
    out.update({
        "mean": _round(mean), "median": _round(median),
        "mode": [_round(v) for v, c in modes if c == top][:5] if top > 1 else [],
        "sd": _round(sd), "variance": _round(sd ** 2), "min": _round(values.min()), "max": _round(values.max()),
        "range": _round(values.max() - values.min()), "q1": _round(q1), "q3": _round(q3), "iqr": _round(q3 - q1),
        "cv": _round(100 * sd / mean, 1) if mean else None,
        "skewness": _round(sps.skew(values, bias=False)) if n > 2 and sd > 0 else None,
        "kurtosis": _round(sps.kurtosis(values, bias=False)) if n > 3 and sd > 0 else None,
        "box": box_of(values), "histogram": histogram_of(values),
        "points": sorted(({"name": r["name"], "value": _round(r[key])} for r in rows if r.get(key) is not None),
                         key=lambda point: point["value"]),
    })
    if 3 <= n <= 5000 and sd > 0:
        w, p = sps.shapiro(values)
        out["normality"] = {"test": "Shapiro–Wilk", "statistic": _round(w), "p": _round(p, 4),
                            "normal": bool(p >= ALPHA),
                            "verdict": f"{'Looks' if p >= ALPHA else 'Does not look'} normally distributed "
                                       f"(Shapiro–Wilk, {p_text(p)})."}
        ordered = np.sort(values)
        theoretical = sps.norm.ppf((np.arange(1, n + 1) - 0.5) / n)
        out["qq"] = [{"x": _round(t), "y": _round(v)} for t, v in zip(theoretical, ordered, strict=True)]
        grid = np.linspace(values.min(), values.max(), 60)
        out["density"] = [{"x": _round(x), "y": _round(y, 6)} for x, y in zip(grid, sps.gaussian_kde(values)(grid),
                                                                              strict=True)]
    if out["skewness"] is not None:
        s = out["skewness"]
        out["shape"] = ("roughly symmetric" if abs(s) < 0.5 else "right-skewed (a long tail of high values)"
                        if s > 0 else "left-skewed (a long tail of low values)")
    # Outliers: Tukey's IQR rule, |z| > 3 and the leave-one-out interval, flagged (never removed)
    iqr = q3 - q1
    named = [(r[key], r["name"]) for r in rows if r.get(key) is not None]
    out["outliers"] = [
        {"name": name, "value": _round(v), "rule": rule}
        for v, name in named
        for rule in (["IQR"] if v < q1 - 1.5 * iqr or v > q3 + 1.5 * iqr else [])
        + (["z > 3"] if sd > 0 and abs((v - mean) / sd) > 3 else [])
        + (["leave-one-out"] if outside_the_others(values, v) else [])
    ]
    if n < SMALL:
        out["warnings"].append(f"Only {n} values: treat these figures with care.")
    return out


def frequencies(rows: list[dict[str, Any]], key: str) -> dict[str, Any]:
    values = [r[key] for r in rows if r.get(key) is not None]
    counts = Counter(values)
    order = STATUS_ORDER if key == "status" else sorted(counts, key=lambda k: (-counts[k], k))
    total = len(values)
    bars = [{"label": k, "count": counts[k], "percent": _round(100 * counts[k] / total, 1)}
            for k in order if counts.get(k)]
    return {"n": total, "missing": len(rows) - total, "categories": len(counts),
            "mode": counts.most_common(1)[0][0] if counts else None, "bars": bars,
            "rare": [b["label"] for b in bars if b["count"] < SMALL and len(bars) > 1], "warnings": []}


def correlation(rows: list[dict[str, Any]], x: str, y: str) -> dict[str, Any]:
    pairs = [(r[x], r[y], r["name"]) for r in rows if r.get(x) is not None and r.get(y) is not None]
    out: dict[str, Any] = {"kind": "number-number", "n": len(pairs), "warnings": [],
                           "points": [{"x": _round(a), "y": _round(b), "label": n} for a, b, n in pairs]}
    if len(pairs) < 3:
        out["warnings"].append("At least 3 people with both values are needed.")
        return out
    xs, ys = np.array([p[0] for p in pairs], float), np.array([p[1] for p in pairs], float)
    if xs.std() == 0 or ys.std() == 0:
        out["warnings"].append("One of the two doesn't vary, so there's no relationship to measure.")
        return out
    pearson, spearman, kendall = sps.pearsonr(xs, ys), sps.spearmanr(xs, ys), sps.kendalltau(xs, ys)
    fit = sps.linregress(xs, ys)
    r = float(spearman.statistic)
    strength = "very weak" if abs(r) < 0.2 else "weak" if abs(r) < 0.4 else "moderate" if abs(r) < 0.6 else \
        "strong" if abs(r) < 0.8 else "very strong"
    direction = "positive" if r > 0 else "negative"
    out.update({
        "pearson": {"r": _round(pearson.statistic), "p": _round(pearson.pvalue, 4)},
        "spearman": {"rho": _round(spearman.statistic), "p": _round(spearman.pvalue, 4)},
        "kendall": {"tau": _round(kendall.statistic), "p": _round(kendall.pvalue, 4)},
        "line": {"slope": _round(fit.slope, 5), "intercept": _round(fit.intercept, 5), "r2": _round(fit.rvalue ** 2)},
        "verdict": (f"A {strength} {direction} relationship (Spearman ρ = {r:.2f}, {p_text(spearman.pvalue)}): "
                    + ("unlikely to be chance." if spearman.pvalue < ALPHA else "it could be chance.")
                    + " A relationship isn't a cause."),
    })
    if len(pairs) < 10:
        out["warnings"].append(f"Only {len(pairs)} people: a relationship can look stronger or weaker than it is.")
    return out


def compare_groups(rows: list[dict[str, Any]], group: str, value: str) -> dict[str, Any]:
    by: dict[str, list[float]] = defaultdict(list)
    for r in rows:
        if r.get(group) is not None and r.get(value) is not None:
            by[r[group]].append(float(r[value]))
    order = STATUS_ORDER if group == "status" else sorted(by)
    groups = [{"label": g, "n": len(v), "mean": _round(np.mean(v)), "median": _round(np.median(v)),
               "sd": _round(np.std(v, ddof=1)) if len(v) > 1 else None, "box": box_of(np.array(v)),
               "values": [_round(x) for x in v]} for g in order if (v := by.get(g))]
    out: dict[str, Any] = {"kind": "category-number", "group": group, "value": value,
                           "n": sum(g["n"] for g in groups), "groups": groups,
                           "warnings": [f"{g['label']}: only {g['n']} {'person' if g['n'] == 1 else 'people'}."
                                        for g in groups if g["n"] < SMALL]}
    usable = [np.array(by[g["label"]]) for g in groups if g["n"] >= 2]
    if len(usable) < 2:
        out["warnings"].append("At least two groups of two or more people are needed to compare them.")
        return out
    normal = all(len(v) < 3 or np.std(v) == 0 or sps.shapiro(v).pvalue >= ALPHA for v in usable)
    pooled = np.concatenate(usable)
    if len(usable) == 2:
        a, b = usable
        welch = sps.ttest_ind(a, b, equal_var=False)
        mann = sps.mannwhitneyu(a, b, alternative="two-sided")
        sd = math.sqrt(((len(a) - 1) * a.var(ddof=1) + (len(b) - 1) * b.var(ddof=1)) / (len(a) + len(b) - 2))
        d = (a.mean() - b.mean()) / sd if sd else 0.0
        size = "negligible" if abs(d) < 0.2 else "small" if abs(d) < 0.5 else "medium" if abs(d) < 0.8 else "large"
        main = welch if normal else mann
        out["tests"] = [
            {"name": "Welch's t-test", "statistic": _round(welch.statistic), "p": _round(welch.pvalue, 4),
             "used": normal},
            {"name": "Mann–Whitney U", "statistic": _round(mann.statistic), "p": _round(mann.pvalue, 4),
             "used": not normal},
        ]
        out["effect"] = {"name": "Cohen's d", "value": _round(d), "size": size}
    else:
        anova = sps.f_oneway(*usable)
        kruskal = sps.kruskal(*usable)
        grand = pooled.mean()
        between = sum(len(v) * (v.mean() - grand) ** 2 for v in usable)
        total = ((pooled - grand) ** 2).sum()
        eta = between / total if total else 0.0
        size = "negligible" if eta < 0.01 else "small" if eta < 0.06 else "medium" if eta < 0.14 else "large"
        main = anova if normal else kruskal
        out["tests"] = [
            {"name": "One-way ANOVA", "statistic": _round(anova.statistic), "p": _round(anova.pvalue, 4),
             "used": normal},
            {"name": "Kruskal–Wallis", "statistic": _round(kruskal.statistic), "p": _round(kruskal.pvalue, 4),
             "used": not normal},
        ]
        out["effect"] = {"name": "η² (eta squared)", "value": _round(eta), "size": size}
    p = float(main.pvalue)
    why = "the values look normal in every group" if normal else "the values aren't normal in every group"
    out["verdict"] = (f"The groups {'differ' if p < ALPHA else 'do not clearly differ'} ({p_text(p)}; "
                      f"{out['tests'][0 if normal else 1]['name']}, chosen because {why}). "
                      f"Effect size: {out['effect']['size']}.")
    return out


def crosstab(rows: list[dict[str, Any]], x: str, y: str) -> dict[str, Any]:
    pairs = [(r[x], r[y]) for r in rows if r.get(x) is not None and r.get(y) is not None]
    xs = STATUS_ORDER if x == "status" else sorted({a for a, _ in pairs})
    ys = STATUS_ORDER if y == "status" else sorted({b for _, b in pairs})
    xs, ys = [a for a in xs if any(p[0] == a for p in pairs)], [b for b in ys if any(p[1] == b for p in pairs)]
    table = np.array([[sum(1 for p in pairs if p == (a, b)) for b in ys] for a in xs], dtype=float)
    out: dict[str, Any] = {"kind": "category-category", "n": len(pairs), "rows": xs, "columns": ys,
                           "counts": table.astype(int).tolist(), "warnings": []}
    if table.size == 0 or len(xs) < 2 or len(ys) < 2:
        out["warnings"].append("Both need at least two categories to look for a link.")
        return out
    out["row_percent"] = [[_round(100 * c / s, 1) if s else 0 for c in row] for row, s in zip(table, table.sum(1),
                                                                                              strict=True)]
    chi2, p, dof, expected = sps.chi2_contingency(table)
    v = math.sqrt(chi2 / (table.sum() * (min(table.shape) - 1))) if table.sum() else 0.0
    size = "negligible" if v < 0.1 else "small" if v < 0.3 else "medium" if v < 0.5 else "large"
    out["tests"] = [{"name": "Chi-square test of independence", "statistic": _round(chi2), "p": _round(p, 4),
                     "dof": int(dof), "used": True}]
    if table.shape == (2, 2):
        fisher = sps.fisher_exact(table)
        out["tests"].append({"name": "Fisher's exact test", "statistic": _round(fisher.statistic),
                             "p": _round(fisher.pvalue, 4), "used": bool((expected < 5).any())})
        if (expected < 5).any():
            out["tests"][0]["used"] = False
            p = fisher.pvalue
    elif (expected < 5).any():
        out["warnings"].append("Some combinations are expected fewer than 5 times: the chi-square test is rough here.")
    out["effect"] = {"name": "Cramér's V", "value": _round(v), "size": size}
    out["verdict"] = (f"The two {'look linked' if p < ALPHA else 'do not look linked'} ({p_text(p)}). "
                      f"Strength: {size}.")
    return out


def analyse(dataset: Dataset, kind: str, x: str, y: str | None) -> dict[str, Any]:
    kinds = {key: derive(dataset, key).kind for key in (x, y) if key is not None}
    if kind == "univariate":
        result = describe(dataset.rows, x) if kinds[x] == "number" else frequencies(dataset.rows, x)
        return {"kind": f"univariate-{kinds[x]}", **result}
    if y is None or x == y:
        raise problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "two_variables", "Choose two different variables.")
    if kinds[x] == "number" and kinds[y] == "number":
        return correlation(dataset.rows, x, y)
    if kinds[x] == "category" and kinds[y] == "category":
        return crosstab(dataset.rows, x, y)
    group, value = (x, y) if kinds[x] == "category" else (y, x)
    return compare_groups(dataset.rows, group, value)


# ---------- the standard dashboards ----------

def percentile_of(values: np.ndarray, value: float) -> float:
    return _round(sps.percentileofscore(values, value, kind="weak"), 1)


def dashboard(dataset: Dataset, level: str, person_id: str | None) -> dict[str, Any]:
    rows = dataset.rows
    submitted = [r for r in rows if r.get("score") is not None]
    scores = numbers(rows, "score")
    key = "final_score" if rows and all(r.get("final_score") is not None for r in submitted) and submitted \
        else "score"
    meets = [r for r in submitted if r.get("meets_minimum") == "Yes"]
    out: dict[str, Any] = {
        "kpis": {
            "people": len(rows), "submitted": len(submitted),
            "approved": sum(1 for r in rows if r["status"] == "Approved"),
            "median_score": _round(np.median(scores)) if len(scores) else None,
            "meets_minimum": _round(100 * len(meets) / len(submitted), 1) if submitted and dataset.total_minimum
            is not None else None,
        },
        "score_key": key, "total_minimum": dataset.total_minimum,
        "distribution": describe(rows, key),
        "statuses": frequencies(rows, "status"),
        "parts": [],
        "items": [],
        "people": [{"id": r["person_id"], "name": r["name"], "department": r["department"]}
                   for r in sorted(rows, key=lambda r: r["name"])],  # the Person level's list
    }
    for part in dataset.parts:
        values = numbers(rows, f"part:{part['id']}")
        out["parts"].append({
            "id": part["id"], "label": f"{part.get('numeral', '')} {part['name']['en']}".strip(), "n": len(values),
            "mean": _round(values.mean()) if len(values) else None,
            "median": _round(np.median(values)) if len(values) else None,
            "min": part.get("min"), "cap": part.get("cap"),
            "meets": _round(100 * (values >= part["min"]).mean(), 1) if len(values) and part.get("min") is not None
            else None,
        })
    # Which items people use, and which get rejected (the form's weak spots)
    per_item: dict[str, Counter] = defaultdict(Counter)
    for entry in dataset.entries:
        per_item[entry["item_id"]][entry["status"]] += 1
    for item_id, c in sorted(per_item.items(), key=lambda kv: -sum(kv[1].values()))[:15]:
        decided = c["approved"] + c["rejected"]
        info = dataset.items.get(item_id, {"code": item_id, "name": item_id})
        out["items"].append({"id": item_id, "label": f"{info['code']} {info['name']}".strip(),
                             "entries": sum(c.values()), "approved": c["approved"], "rejected": c["rejected"],
                             "rejection_rate": _round(100 * c["rejected"] / decided, 1) if decided else None})
    # Groups one level down: faculties for the university, departments for a faculty
    group = {"university": "faculty", "faculty": "department"}.get(level)
    if group:
        out["groups"] = {"by": group, **compare_groups(rows, group, key)}
    if level == "person" and person_id:
        person = next((r for r in rows if r["person_id"] == person_id), None)
        if person is None:
            raise problem(status.HTTP_404_NOT_FOUND, "not_in_set", "That person isn't in this evaluation set.")
        department = [r for r in rows if r["department"] == person["department"]]
        compare = []
        for variable in [v for v in dataset.variables if v.kind == "number" and v.group in ("Scores", "Parts")]:
            value = person.get(variable.key)
            mine, everyone = numbers(department, variable.key), numbers(rows, variable.key)
            compare.append({
                "key": variable.key, "label": variable.label, "value": value,
                "department_median": _round(np.median(mine)) if len(mine) else None,
                "median": _round(np.median(everyone)) if len(everyone) else None,
                "department_percentile": percentile_of(mine, value) if value is not None and len(mine) else None,
                "percentile": percentile_of(everyone, value) if value is not None and len(everyone) else None,
                "minimum": dataset.total_minimum if variable.key in ("score", "final_score") else next(
                    (p.get("min") for p in dataset.parts if f"part:{p['id']}" == variable.key), None),
            })
        out["person"] = {"name": person["name"], "department": person["department"], "status": person["status"],
                         "department_size": len(department), "compare": compare,
                         "entries": {k: person.get(k) for k in ("entries", "approved", "rejected")}}
    return out


class WosStatus(BaseModel):
    """How much of the Web of Science numbers is there"""
    available: bool
    people: int
    searchable: int  # with a ResearcherID or ORCID
    checked: int
    oldest: datetime | None


def wos_status(data: Dataset) -> WosStatus:
    when = [checked_at for _, checked_at in data.wos.values() if checked_at]
    return WosStatus(available=bool(settings.clarivate_api_key), people=len(data.rows),
                     searchable=sum(1 for query, _ in data.wos.values() if query),
                     checked=len(when), oldest=min(when, default=None))


# ---------- endpoints ----------

def allowed(db: Session, actor: Actor, org_id: uuid.UUID) -> str:
    get_organization(db, org_id)
    return authorize(db, actor, Action.VIEW_STATISTICS, org_id)


class FormChoice(BaseModel):
    form_ref: str
    name: Localized
    sent: int
    submitted: int
    approved: int


class SetChoice(BaseModel):
    period: PeriodOut
    forms: list[FormChoice]


@router.get("/sets", response_model=list[SetChoice])
def sets(org_id: uuid.UUID, actor: Actor = Depends(get_actor), db: Session = Depends(get_db)):
    """The periods and forms that have evaluations among the people one may see, newest period first"""
    role = allowed(db, actor, org_id)
    people, left = counted_people(db, org_id, actor, role)
    ids = [p.id for p in people]
    found: dict[uuid.UUID, dict[str, list[Evaluation]]] = defaultdict(lambda: defaultdict(list))
    if ids:
        for evaluation, period in db.execute(select(Evaluation, EvaluationPeriod).join(
                EvaluationPeriod, EvaluationPeriod.id == Evaluation.period_id).where(
                Evaluation.organization_id == org_id, Evaluation.user_id.in_(ids),
                Evaluation.withdrawn_at.is_(None))):
            if still_counts(evaluation, period, left):
                found[evaluation.period_id][evaluation.form_ref].append(evaluation)
    periods = db.scalars(select(EvaluationPeriod).where(EvaluationPeriod.id.in_(list(found)))
                         .order_by(EvaluationPeriod.starts_on.desc())).all() if found else []
    return [SetChoice(period=to_out(period), forms=[
        FormChoice(form_ref=ref, name=name_of(evaluations[0]), sent=len(evaluations),
                   submitted=sum(1 for e in evaluations if e.submitted_at),
                   approved=sum(1 for e in evaluations if e.review_state == "approved"))
        for ref, evaluations in found[period.id].items()]) for period in periods]


class DatasetOut(BaseModel):
    period: PeriodOut
    form_name: Localized | None
    total_minimum: float | None
    variables: list[Variable]
    rows: list[dict[str, Any]]
    overview: dict[str, Any]
    names_ka: dict[str, str]
    generated_at: datetime


def missing_by_department(dataset: Dataset) -> list[dict[str, Any]]:
    """Whether values are missing more in some departments than others: then comparing departments is unfair"""
    departments = sorted({r["department"] for r in dataset.rows})
    out = []
    for v in dataset.variables:
        cells = []
        for d in departments:
            mine = [r for r in dataset.rows if r["department"] == d]
            cells.append({"department": d, "people": len(mine), "missing": sum(r.get(v.key) is None for r in mine)})
        total = sum(c["missing"] for c in cells)
        if not total:
            continue
        p = None
        if total < len(dataset.rows) and len(cells) > 1:
            p = float(sps.chi2_contingency([[c["missing"], c["people"] - c["missing"]] for c in cells]).pvalue)
        out.append({"key": v.key, "label": v.label, "cells": cells, "p": _round(p, 4),
                    "uneven": p is not None and p < ALPHA})
    return out


def duplicates_of(dataset: Dataset) -> dict[str, Any]:
    """Things that look entered twice. The same article claimed by co-authors is fine, so only one person's form is
    looked at; two accounts with one name may be two people"""
    dois = Counter((e["person_id"], e["name"], e["doi"]) for e in dataset.entries if e["doi"])
    names = Counter(" ".join(r["name"].lower().split()) for r in dataset.rows)
    return {"dois": [{"name": name, "doi": doi, "times": times} for (_, name, doi), times in sorted(
                dois.items(), key=lambda item: (item[0][1], item[0][2])) if times > 1],
            "names": [{"name": r["name"], "email": r["email"]} for r in sorted(dataset.rows, key=lambda r: r["name"])
                      if names[" ".join(r["name"].lower().split())] > 1]}


def overview_of(dataset: Dataset) -> dict[str, Any]:
    """The lecture's first look: size, types, missing values per variable and per department, group sizes"""
    n = len(dataset.rows)
    missing = [{"key": v.key, "label": v.label, "kind": v.kind, "missing": sum(1 for r in dataset.rows
                                                                              if r.get(v.key) is None),
                "percent": _round(100 * sum(1 for r in dataset.rows if r.get(v.key) is None) / n, 1) if n else None}
               for v in dataset.variables]
    by_department: dict[str, Counter] = defaultdict(Counter)
    for r in dataset.rows:
        by_department[r["department"]]["people"] += 1
        by_department[r["department"]]["not submitted"] += r.get("score") is None
    return {"rows": n, "variables": len(dataset.variables),
            "numbers": sum(1 for v in dataset.variables if v.kind == "number"),
            "categories": sum(1 for v in dataset.variables if v.kind == "category"),
            "missing": missing,
            "missing_by_department": missing_by_department(dataset), "duplicates": duplicates_of(dataset),
            "groups": [{"department": d, "people": c["people"], "not_submitted": c["not submitted"],
                        "small": c["people"] < SMALL} for d, c in sorted(by_department.items())]}


@router.post("/dataset", response_model=DatasetOut)
def dataset_endpoint(org_id: uuid.UUID, body: SetIn, request: Request, actor: Actor = Depends(get_actor),
                     db: Session = Depends(get_db)):
    """The rows behind every statistic, one per person (the Data view, and the Excel download). Audited."""
    role = allowed(db, actor, org_id)
    data = build_dataset(db, org_id, actor, role, body)
    audit.record(db, "statistics.dataset_read", entity_type="evaluation_period", entity_id=data.period.id,
                 actor_user_id=actor.user.id, organization_id=org_id, acting_role=role,
                 after={"form": body.form_ref, "include": body.include, "rows": len(data.rows)},
                 ip=client_ip(request))
    db.commit()
    return DatasetOut(period=to_out(data.period), form_name=data.form_name, total_minimum=data.total_minimum,
                      variables=data.variables, rows=data.rows, overview=overview_of(data), names_ka=data.names_ka,
                      generated_at=datetime.now(UTC))


class DashboardIn(SetIn):
    level: Literal["university", "faculty", "department", "person"] = "university"
    person_id: uuid.UUID | None = None


@router.post("/dashboard")
def dashboard_endpoint(org_id: uuid.UUID, body: DashboardIn, actor: Actor = Depends(get_actor),
                       db: Session = Depends(get_db)) -> dict[str, Any]:
    """The standard view of one level: figures, the score distribution, parts, statuses, items, groups"""
    role = allowed(db, actor, org_id)
    data = build_dataset(db, org_id, actor, role, body)
    return {"period": to_out(data.period), "form_name": data.form_name, "variables": data.variables,
            "names_ka": data.names_ka, "web_of_science": wos_status(data),
            **dashboard(data, body.level, str(body.person_id) if body.person_id else None)}


class AnalysisIn(SetIn):
    kind: Literal["univariate", "bivariate"]
    x: str = Field(min_length=1, max_length=160)
    y: str | None = Field(None, max_length=160)


@router.post("/analyze")
def analyze_endpoint(org_id: uuid.UUID, body: AnalysisIn, actor: Actor = Depends(get_actor),
                     db: Session = Depends(get_db)) -> dict[str, Any]:
    """One analysis of one or two variables, with its statistics, tests and the data to plot"""
    role = allowed(db, actor, org_id)
    data = build_dataset(db, org_id, actor, role, body)
    result = analyse(data, body.kind, body.x, body.y)
    labels = {v.key: v.label for v in data.variables}
    return {"x": body.x, "y": body.y, "x_label": labels.get(body.x), "y_label": labels.get(body.y) if body.y else None,
            **result}


class ReportIn(SetIn):
    level: Literal["university", "faculty", "department", "person"]
    format: Literal["pdf", "excel"]
    sections: list[str] = Field(default_factory=list, max_length=20)
    analyses: int = Field(0, ge=0, le=100)


@router.post("/report", status_code=status.HTTP_204_NO_CONTENT)
def report_downloaded(org_id: uuid.UUID, body: ReportIn, request: Request, actor: Actor = Depends(get_actor),
                      db: Session = Depends(get_db)) -> Response:
    """Called when someone downloads a statistics report (the browser makes the file): kept in the audit log, since
    the file leaves PEA"""
    role = allowed(db, actor, org_id)
    period = find_period(db, org_id, body.period_id)
    audit.record(db, "statistics.report_downloaded", entity_type="evaluation_period", entity_id=period.id,
                 actor_user_id=actor.user.id, organization_id=org_id, acting_role=role,
                 after={"format": body.format, "level": body.level, "form": body.form_ref, "include": body.include,
                        "units": [str(u) for u in body.unit_ids], "sections": body.sections,
                        "analyses": body.analyses}, ip=client_ip(request))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
