"""EVA's tools: read-only questions EVA can ask PEA while answering. They change nothing.

Each tool works for one person (Scope) and reaches only what that person could already see in PEA:
    everyone         their own profile, research outputs, evaluations and suggestions
    Coordinators     facts about the Researchers they coordinate (Admins: everyone in the organization) and the forms
    and Admins       waiting for their review. Never anyone's score: EVA doesn't compare or rank people.

What a tool returns is sent to Anthropic as part of the question, so keep it to what the answer needs:
no file contents, no email addresses of other people."""

import json
from collections.abc import Callable
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.evaluations import today
from app.models import Profile, ProfileEntry, ResearchOutput
from app.suggestions import Scope, plain, suggestions_for

MAX_OUTPUTS = 200
MAX_PEOPLE = 300
BIOGRAPHY_CHARS = 1500

Tool = Callable[[Session, Scope, dict[str, Any]], Any]


def _name(value: dict[str, str] | None) -> str | None:
    return (value or {}).get("en") or (value or {}).get("ka") if value else None


def my_profile(db: Session, scope: Scope, args: dict[str, Any]) -> Any:
    from app.profiles import build_profile
    user = scope.actor.user
    built = build_profile(db, user)
    profile = db.get(Profile, user.id)
    sections = dict(db.execute(select(ProfileEntry.section, func.count()).where(ProfileEntry.user_id == user.id)
                               .group_by(ProfileEntry.section)).all())
    research = profile.research if profile else {}
    affiliation = next((a for a in built.affiliations if a.organization.id == scope.organization_id), None)
    return {
        "name": built.display_name,
        "organization": _name(affiliation.organization.name) if affiliation else None,
        "faculty": _name(affiliation.faculty.name) if affiliation and affiliation.faculty else None,
        "department": _name(affiliation.department.name) if affiliation and affiliation.department else None,
        "position": _name(affiliation.position.name) if affiliation and affiliation.position else None,
        "coordinator": affiliation.coordinator.name if affiliation and affiliation.coordinator else None,
        "identifiers": {key: value for key, value in built.identifiers.model_dump().items() if value},
        "orcid_connected": built.orcid_verified,
        "biography": {lang: plain(text)[:BIOGRAPHY_CHARS] for lang, text in built.biography.items() if plain(text)},
        "has_photo": built.photo_url is not None,
        "profile_public": built.is_public,
        "research_interests": research.get("interests", []),
        "research_projects": len(research.get("projects", [])),
        "teaching_interests": (profile.teaching if profile else {}).get("interests", []),
        "profile_sections": sections,  # e.g. {"education": 2, "awards": 1}
    }


def my_research_outputs(db: Session, scope: Scope, args: dict[str, Any]) -> Any:
    query = select(ResearchOutput).where(ResearchOutput.user_id == scope.actor.user.id)
    if isinstance(args.get("year_from"), int):
        query = query.where(ResearchOutput.year >= args["year_from"])
    if isinstance(args.get("year_to"), int):
        query = query.where(ResearchOutput.year <= args["year_to"])
    if args.get("kind") in ("publication", "dataset", "software"):
        query = query.where(ResearchOutput.kind == args["kind"])
    outputs = db.scalars(query.order_by(ResearchOutput.year.desc().nulls_last(), ResearchOutput.title)
                         .limit(MAX_OUTPUTS + 1)).all()
    return {
        "outputs": [{"title": o.title, "year": o.year, "kind": o.kind, "type": o.subtype, "status": o.status,
                     "venue": o.venue or None, "doi": o.doi or None, "authors": o.authors[:300] or None}
                    for o in outputs[:MAX_OUTPUTS]],
        "more_not_shown": len(outputs) > MAX_OUTPUTS,
    }


def my_evaluations(db: Session, scope: Scope, args: dict[str, Any]) -> Any:
    from app.sent_evaluations import my_evaluations as briefs
    found = []
    for e in briefs(user=scope.actor.user, db=db):
        found.append({
            "period": e.period.name, "opens": str(e.period.starts_on), "deadline": str(e.period.ends_on),
            "deadline_extended": e.deadline_extended, "period_status": e.period.status,
            "publications_counted_from": e.period.publication_from, "publications_counted_to": e.period.publication_to,
            "form": e.form_name.en, "state": e.state, "submitted": e.submitted_at is not None,
            "review": e.review_state, "review_comment": e.review_comment,
            "score_so_far": e.score, "final_score": e.final_score, "minimum_total": e.total_minimum,
            "parts": [{"name": p.name, "score": p.score, "minimum": p.min, "counts_up_to": p.cap} for p in e.parts],
            "entries": e.entries, "rejected_entries": e.rejected, "entries_without_evidence": e.missing_files,
        })
    return {"evaluations": found}


def my_suggestions(db: Session, scope: Scope, args: dict[str, Any]) -> Any:
    return {"suggestions": [s.model_dump() for s in suggestions_for(db, scope)]}


def people_overview(db: Session, scope: Scope, args: dict[str, Any]) -> Any:
    from app.evaluations import status_of as period_status
    from app.models import EvaluationPeriod
    from app.sent_evaluations import active_evaluations, roster
    from app.statistics import status_of as form_status
    people = roster(db, scope.organization_id, scope.actor, scope.role)[:MAX_PEOPLE]
    ids = [p.id for p in people]
    profiles = {p.user_id: p for p in db.scalars(select(Profile).where(Profile.user_id.in_(ids)))} if ids else {}
    year = today().year
    counts = dict(db.execute(select(ResearchOutput.user_id, func.count()).where(
        ResearchOutput.user_id.in_(ids), ResearchOutput.year == year).group_by(ResearchOutput.user_id)).all()) \
        if ids else {}
    totals = dict(db.execute(select(ResearchOutput.user_id, func.count()).where(
        ResearchOutput.user_id.in_(ids)).group_by(ResearchOutput.user_id)).all()) if ids else {}
    period = next((p for p in db.scalars(select(EvaluationPeriod).where(
        EvaluationPeriod.organization_id == scope.organization_id, EvaluationPeriod.archived_at.is_(None))
        .order_by(EvaluationPeriod.starts_on.desc())) if period_status(p, today()) != "upcoming"), None)
    forms = active_evaluations(db, period.id, ids) if period else {}
    return {
        "scope": "everyone in the organization" if scope.role == "admin" else "the researchers you coordinate",
        "evaluation_period": period.name if period else None,
        "people": [{
            "name": p.display_name,
            "department": _name(p.department.name) if p.department else None,
            "position": _name(p.position.name) if p.position else None,
            "has_orcid": bool(profiles.get(p.id) and profiles[p.id].identifiers.get("orcid")),
            f"research_outputs_{year}": counts.get(p.id, 0),
            "research_outputs_total": totals.get(p.id, 0),
            "evaluation_form": form_status(forms[p.id]) if p.id in forms else "Not sent",
            "signed_in_before": p.last_login_at is not None,
        } for p in people],
    }


def review_queue(db: Session, scope: Scope, args: dict[str, Any]) -> Any:
    from app.evaluation_reviews import review_queue as queue
    return {"periods": [{"period": row.period.name, "deadline": str(row.period.ends_on), "forms_sent": row.sent,
                         "submitted": row.submitted, "waiting_for_review": row.to_review}
                        for row in queue(actor=scope.actor, db=db) if row.organization_id == scope.organization_id]}


_YEAR = {"type": "integer", "minimum": 1900, "maximum": 2100}
_NO_INPUT: dict[str, Any] = {"type": "object", "properties": {}, "additionalProperties": False}

# name -> (tool, description, input schema, roles that get it)
TOOLS: dict[str, tuple[Tool, str, dict[str, Any], frozenset[str]]] = {
    "get_my_profile": (my_profile, "The user's own PEA profile: name, department, position, coordinator, "
                       "identifiers (ORCID etc.), biography, research and teaching interests, and how many "
                       "entries each profile section has.", _NO_INPUT, frozenset({"admin", "coordinator", "member"})),
    "get_my_research_outputs": (my_research_outputs, "The user's own research outputs (publications, datasets, "
                                "software) as listed on their PEA profile, newest first. Optional filters.",
                                {"type": "object", "properties": {
                                    "year_from": _YEAR, "year_to": _YEAR,
                                    "kind": {"type": "string", "enum": ["publication", "dataset", "software"]}},
                                 "additionalProperties": False}, frozenset({"admin", "coordinator", "member"})),
    "get_my_evaluations": (my_evaluations, "The evaluation forms sent to the user: period, deadline, state, "
                           "review decision and comment, score so far, per-part scores and minimums, entries "
                           "rejected or without evidence.", _NO_INPUT, frozenset({"admin", "coordinator", "member"})),
    "get_my_suggestions": (my_suggestions, "PEA's fixed checks of what the user could improve (missing ORCID, "
                           "publications without DOI, empty biography...). Codes with counts and the PEA page "
                           "to fix each.", _NO_INPUT, frozenset({"admin", "coordinator", "member"})),
    "get_people_overview": (people_overview, "Facts about the people the user is responsible for (a coordinator's "
                            "researchers; for an admin, everyone): department, position, whether they have an "
                            "ORCID iD, research outputs this year and in total, and their evaluation form's status "
                            "in the latest period. No scores.", _NO_INPUT, frozenset({"admin", "coordinator"})),
    "get_review_queue": (review_queue, "Evaluation periods with forms the user sent, how many came back and how "
                         "many wait for the user's review.", _NO_INPUT, frozenset({"admin", "coordinator"})),
}


def tools_for(role: str) -> list[dict[str, Any]]:
    """The tool definitions for Anthropic, in a fixed order (it keeps the prompt cache valid)"""
    return [{"name": name, "description": description, "input_schema": schema}
            for name, (_, description, schema, roles) in TOOLS.items() if role in roles]


def valid_input(name: str, args: Any) -> bool:
    """The model's input checked against the schema (only small, flat ones here)"""
    if not isinstance(args, dict):
        return False
    properties = TOOLS[name][2]["properties"]
    for key, value in args.items():
        spec = properties.get(key)
        if spec is None:
            return False
        if spec["type"] == "integer" and not (isinstance(value, int) and spec["minimum"] <= value <= spec["maximum"]):
            return False
        if spec["type"] == "string" and value not in spec.get("enum", [value]):
            return False
    return True


def run_tool(db: Session, scope: Scope, name: str, args: Any) -> tuple[str, bool]:
    """The tool's answer as JSON, and whether it failed. A tool not given to this role is refused."""
    entry = TOOLS.get(name)
    if entry is None or scope.role not in entry[3]:
        return json.dumps({"error": "This tool isn't available."}), True
    if not valid_input(name, args):
        return json.dumps({"error": "Invalid input for this tool."}), True
    return json.dumps(entry[0](db, scope, args), ensure_ascii=False, default=str), False
