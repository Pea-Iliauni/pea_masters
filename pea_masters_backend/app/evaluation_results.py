"""Evaluation results for a period, one row per person: what Administration → Evaluations downloads as Excel, and the
dataset the statistics will be built on.

Same people as the period's roster (app/sent_evaluations.py roster): a Coordinator's Researchers, or everyone for
Admins; and, when they took part, those who have left since and the person asking.
Only what was submitted counts (the snapshot the reviewer sees), never a draft: a form that was sent but not
submitted yet has its state and no scores. Every request is kept in the audit log, since the file leaves PEA."""

import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app import audit
from app.auth.sessions import client_ip
from app.authz import Action, Actor, authorize, get_actor, get_organization
from app.db import get_db
from app.evaluation_reviews import sent_entries
from app.evaluations import Localized, PeriodOut, find_period, to_out
from app.models import Evaluation
from app.people import PersonOut
from app.sent_evaluations import (
    ReviewState,
    State,
    active_evaluations,
    counted_people,
    name_of,
    number,
    scores_of,
    still_counts,
)

router = APIRouter(tags=["evaluation results"])

SENT = {"submitted", "approved", "rejected"}


class ResultPart(BaseModel):
    id: str
    numeral: str
    name: str
    score: float  # approved entries, within the form's limits
    claimed: float  # every entry sent, within the same limits
    min: float | None
    cap: float | None


class ResultRow(BaseModel):
    person: PersonOut
    evaluation_id: uuid.UUID | None  # null: no form sent for this period
    form_ref: str | None
    form_name: Localized | None
    state: State | None
    review_state: ReviewState | None
    sent_at: datetime | None
    submitted_at: datetime | None
    reviewed_at: datetime | None
    final_score: float | None  # set when approved
    score: float | None  # approved entries so far; null until submitted
    claimed: float | None
    total_minimum: float | None
    parts: list[ResultPart]
    entries: int  # sent (hidden ones aren't sent)
    approved: int
    rejected: int
    waiting: int  # not decided yet


class ResultsOut(BaseModel):
    period: PeriodOut
    generated_at: datetime
    rows: list[ResultRow]


def result_row(person: PersonOut, evaluation: Evaluation | None) -> ResultRow:
    empty: dict[str, Any] = dict(evaluation_id=None, form_ref=None, form_name=None, state=None, review_state=None,
                                 sent_at=None, submitted_at=None, reviewed_at=None, final_score=None, score=None,
                                 claimed=None, total_minimum=None, parts=[],
                                 entries=0, approved=0, rejected=0, waiting=0)
    if evaluation is None:
        return ResultRow(person=person, **empty)
    row = dict(empty, evaluation_id=evaluation.id, form_ref=evaluation.form_ref, form_name=name_of(evaluation),
               state=evaluation.state, review_state=evaluation.review_state, sent_at=evaluation.sent_at,
               submitted_at=evaluation.submitted_at, reviewed_at=evaluation.reviewed_at,
               final_score=number(evaluation.final_score),
               total_minimum=evaluation.form_structure.get("total_minimum"))
    if evaluation.submitted_at is not None:
        entries = sent_entries(evaluation)
        approved, parts = scores_of(evaluation.form_structure, entries, {"approved"})
        claimed, claimed_parts = scores_of(evaluation.form_structure, entries, SENT | {"draft"})
        statuses = [e["status"] for e in entries]
        row.update(
            score=float(approved), claimed=float(claimed), entries=len(entries),
            approved=statuses.count("approved"), rejected=statuses.count("rejected"),
            waiting=len(entries) - statuses.count("approved") - statuses.count("rejected"),
            parts=[ResultPart(id=part["id"], numeral=part.get("numeral", ""), name=part["name"]["en"],
                              score=float(points), claimed=float(claimed_points), min=part.get("min"),
                              cap=part.get("cap"))
                   for (part, points), (_, claimed_points) in zip(parts, claimed_parts, strict=True)])
    return ResultRow(person=person, **row)


@router.get("/api/v1/orgs/{org_id}/evaluation-periods/{period_id}/results", response_model=ResultsOut)
def results(org_id: uuid.UUID, period_id: uuid.UUID, request: Request, actor: Actor = Depends(get_actor),
            db: Session = Depends(get_db)):
    """Everyone this person sends forms to (and who left since, if they took part), with their
    form's state and scores for the period."""
    get_organization(db, org_id)
    role = authorize(db, actor, Action.SEND_EVALUATIONS, org_id)
    period = find_period(db, org_id, period_id)
    people, left = counted_people(db, org_id, actor, role)
    sent = {user_id: e for user_id, e in active_evaluations(db, period.id, [p.id for p in people]).items()
            if still_counts(e, period, left)}
    people = [p for p in people if p.id in sent or (p.id not in left and p.id != actor.user.id)]
    rows = [result_row(person, sent.get(person.id)) for person in people]
    audit.record(db, "evaluation_results.read", entity_type="evaluation_period", entity_id=period.id,
                 actor_user_id=actor.user.id, organization_id=org_id, acting_role=role,
                 after={"people": len(rows), "submitted": sum(r.submitted_at is not None for r in rows)},
                 ip=client_ip(request))
    db.commit()
    return ResultsOut(period=to_out(period), generated_at=datetime.now(UTC), rows=rows)
