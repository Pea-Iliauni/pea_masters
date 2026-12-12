"""EVA's suggestions on the dashboard: fixed checks, no AI. Free, instant, and the same answer every time.

Each suggestion is a code with a count and a link; the browser writes the sentence (in English or Georgian).

    Researchers   no ORCID iD · publications without a DOI · no biography · no photo · no research interests ·
                  no research outputs, or none from this year
    Coordinators  facts about the people they coordinate (Admins: everyone in the organization): how many have
    and Admins    no ORCID iD, and how many have nothing from this year. Never scores.

Things the dashboard already shows (forms to fix or review, deadlines, an ORCID iD to connect) aren't repeated."""

import re
import uuid
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.authz import Actor
from app.evaluations import today
from app.models import Profile, ResearchOutput

Code = Literal["no_orcid", "no_doi", "no_biography", "no_photo", "no_research_interests", "no_outputs",
               "nothing_this_year", "people_without_orcid", "people_nothing_this_year"]


class Suggestion(BaseModel):
    code: Code
    count: int = 0  # how many publications or people it's about (0 when it isn't about a number)
    link: str  # where in PEA to fix it


@dataclass
class Scope:
    """Who EVA works for: the person, the organization, and the role they use EVA in"""
    actor: Actor
    organization_id: uuid.UUID
    role: str  # admin | coordinator | member


_TAG = re.compile(r"<[^>]+>")


def plain(html: str) -> str:
    return " ".join(_TAG.sub(" ", html or "").replace("&nbsp;", " ").split())


def own_checks(db: Session, user_id: uuid.UUID) -> list[Suggestion]:
    profile = db.get(Profile, user_id)
    identifiers = profile.identifiers if profile else {}
    biography = profile.biography if profile else {}
    research = profile.research if profile else {}
    found: list[Suggestion] = []
    if not identifiers.get("orcid"):
        found.append(Suggestion(code="no_orcid", link="/profile#identifiers"))
    publications = select(func.count()).select_from(ResearchOutput).where(ResearchOutput.user_id == user_id)
    without_doi = db.scalar(publications.where(ResearchOutput.kind == "publication", ResearchOutput.doi == ""))
    if without_doi:
        found.append(Suggestion(code="no_doi", count=without_doi, link="/profile#outputs"))
    if not any(plain(text) for text in biography.values()):
        found.append(Suggestion(code="no_biography", link="/profile#general"))
    if not (profile and profile.photo_file_id):
        found.append(Suggestion(code="no_photo", link="/profile#general"))
    if not research.get("interests"):
        found.append(Suggestion(code="no_research_interests", link="/profile#research"))
    outputs = db.scalar(publications)
    if not outputs:
        found.append(Suggestion(code="no_outputs", link="/profile#outputs"))
    elif not db.scalar(publications.where(ResearchOutput.year == today().year)):
        found.append(Suggestion(code="nothing_this_year", link="/profile#outputs"))
    return found


def people_checks(db: Session, scope: Scope) -> list[Suggestion]:
    from app.sent_evaluations import roster  # here: sent_evaluations imports a lot
    people = [p.id for p in roster(db, scope.organization_id, scope.actor, scope.role)]
    if not people:
        return []
    with_orcid = db.scalar(select(func.count()).select_from(Profile).where(
        Profile.user_id.in_(people), Profile.identifiers["orcid"].astext.is_not(None),
        Profile.identifiers["orcid"].astext != ""))
    active = db.scalar(select(func.count(func.distinct(ResearchOutput.user_id))).where(
        ResearchOutput.user_id.in_(people), ResearchOutput.year == today().year))
    found = []
    if len(people) - with_orcid:
        found.append(Suggestion(code="people_without_orcid", count=len(people) - with_orcid, link="/people"))
    if len(people) - active:
        found.append(Suggestion(code="people_nothing_this_year", count=len(people) - active, link="/people"))
    return found


def suggestions_for(db: Session, scope: Scope) -> list[Suggestion]:
    found = own_checks(db, scope.actor.user.id) if "member" in scope.actor.roles_in(scope.organization_id) else []
    if scope.role in ("admin", "coordinator"):
        found += people_checks(db, scope)
    return found
