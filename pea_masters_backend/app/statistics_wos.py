"""Getting the Web of Science numbers for Statistics (documents, citations, h-index in the publication years).

Statistics only read what's saved, so they stay quick and work when Web of Science doesn't. Asking for the numbers is
a button: the page calls this again and again, each call checking a few more people, until nobody is left. Answers are
kept, and asked for again only when they're a day old (app/wos.py)."""

import time
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.authz import Actor, get_actor
from app.db import get_db
from app.statistics import SetIn, allowed, build_dataset
from app.wos import PAGE_PAUSE, SEARCH_FOR, author_records

router = APIRouter(prefix="/api/v1/orgs/{org_id}/statistics", tags=["statistics"])

SECONDS = 10  # one call stops after this long, well before a browser or proxy gives up
MOST = 20  # people in one call
DOWN = 3  # this many failures in a row: it's Web of Science, not one person's identifier


class CheckIn(SetIn):
    after: uuid.UUID | None = None  # the last person the previous call got to


class CheckOut(BaseModel):
    checked: int
    failed: int
    left: int
    after: uuid.UUID | None  # send it back to go on; none: everyone's been asked about


@router.post("/web-of-science", response_model=CheckOut)
def check(org_id: uuid.UUID, body: CheckIn, actor: Actor = Depends(get_actor), db: Session = Depends(get_db)):
    """Asks Web of Science about the next people in this evaluation set whose numbers are missing or a day old"""
    role = allowed(db, actor, org_id)
    data = build_dataset(db, org_id, actor, role, body)
    old = datetime.now(UTC) - SEARCH_FOR
    waiting = sorted((uuid.UUID(person), query) for person, (query, checked_at) in data.wos.items()
                     if query and (checked_at is None or checked_at <= old)
                     and (body.after is None or uuid.UUID(person) > body.after))
    started, checked, failed, in_a_row, asked = time.monotonic(), 0, 0, 0, 0
    for _, query in waiting[:MOST]:
        if asked and time.monotonic() - started > SECONDS:
            break
        if asked:
            time.sleep(PAGE_PAUSE)  # at most 5 requests a second
        asked += 1
        try:
            author_records(db, query)
        except HTTPException as error:
            failed, in_a_row = failed + 1, in_a_row + 1
            if error.detail.get("code") in ("wos_not_configured", "wos_busy") or in_a_row == DOWN:
                raise
        else:
            checked, in_a_row = checked + 1, 0
    left = len(waiting) - asked
    return CheckOut(checked=checked, failed=failed, left=left, after=waiting[asked - 1][0] if left else None)
