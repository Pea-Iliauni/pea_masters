"""Statistics boards: named, saved setups of Administration → Statistics (app/statistics.py).

A board keeps what to show, never the figures: the evaluation set, the level, and an ordered list of overview
sections and analyses, each with an optional note (the owner's reading of it). Opening a board works everything out
again on today's data, for the person opening it: a Coordinator sees only their own researchers whatever the board.

Boards belong to whoever made them; only they change or delete one. They may share it with the organization's other
Admins and Coordinators, who can open it and save a copy of their own. Every change is in the audit log."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import audit
from app.auth.sessions import client_ip
from app.authz import Action, Actor, authorize, get_actor, get_organization
from app.db import get_db
from app.errors import problem
from app.models import StatisticsBoard, User

router = APIRouter(prefix="/api/v1/orgs/{org_id}/statistics/boards", tags=["statistics"])

SECTIONS = {"figures", "distribution", "groups", "parts", "statuses", "items", "person", "person-chart"}
PLOTS = {"histogram", "box", "qq", "bars", "scatter", "means", "heatmap", "line", "stacked", "shares", "grouped",
         "violin", "strip", "density", "cumulative", "medians", "slope", "change", "matrix", "pairs", "coefficients",
         "residuals", "interaction", "biplot", "scree", "loadings", "clusters", "profiles"}
METHODS = {"correlation", "regression", "anova", "pca", "clusters"}
MAX_ITEMS = 40
MAX_BOARDS = 50  # per person


class BoardItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["section", "analysis"]
    section: str | None = Field(None, max_length=40)
    kind: Literal["univariate", "bivariate", "periods", "multivariate"] | None = None
    x: str | None = Field(None, max_length=160)  # "multivariate": the method, and y what it explains
    y: str | None = Field(None, max_length=160)
    variables: list[Annotated[str, StringConstraints(min_length=1, max_length=160)]] = Field(default_factory=list,
                                                                                            max_length=12)
    clusters: int | None = Field(None, ge=2, le=6)
    impute: bool = False
    # "periods": the period (and its form) compared with the board's own
    other_period_id: uuid.UUID | None = None
    other_form_ref: str | None = Field(None, max_length=64)
    plot: str | None = Field(None, max_length=20)
    note: str = Field("", max_length=2000)

    @model_validator(mode="after")
    def _check(self) -> "BoardItem":
        if self.type == "section":
            if self.section not in SECTIONS:
                raise ValueError("Unknown section")
        else:
            if not self.kind or not self.x:
                raise ValueError("An analysis needs its kind and variable")
            if self.kind == "bivariate" and not self.y:
                raise ValueError("A two-variable analysis needs both variables")
            if self.kind == "multivariate" and (self.x not in METHODS or not self.variables):
                raise ValueError("An analysis of several variables needs its method and variables")
            if self.kind == "periods" and not (self.other_period_id and self.other_form_ref):
                raise ValueError("A comparison needs the other period and its form")
            if self.plot is not None and self.plot not in PLOTS:
                raise ValueError("Unknown plot")
        self.note = self.note.strip()
        return self


class BoardDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    period_id: uuid.UUID | None = None
    form_ref: str | None = Field(None, max_length=64)
    include: Literal["approved", "submitted", "sent"] = "submitted"
    level: Literal["university", "faculty", "department", "person"] = "university"
    unit_id: uuid.UUID | None = None  # the faculty or department of those levels
    person_id: uuid.UUID | None = None
    items: list[BoardItem] = Field(default_factory=list, max_length=MAX_ITEMS)


class BoardIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    shared: bool = False
    definition: BoardDefinition

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("Give the board a name")
        return value


class BoardOut(BaseModel):
    id: uuid.UUID
    name: str
    shared: bool
    definition: BoardDefinition
    owner_name: str
    mine: bool
    updated_at: datetime


def out(board: StatisticsBoard, owner: User, actor: Actor) -> BoardOut:
    return BoardOut(id=board.id, name=board.name, shared=board.shared,
                    definition=BoardDefinition.model_validate(board.definition), owner_name=owner.display_name,
                    mine=board.owner_user_id == actor.user.id, updated_at=board.updated_at)


def visible(db: Session, org_id: uuid.UUID, actor: Actor, board_id: uuid.UUID) -> tuple[StatisticsBoard, User]:
    """The board if this person may open it (theirs, or shared in this organization); otherwise "not found" """
    found = db.execute(select(StatisticsBoard, User).join(User, User.id == StatisticsBoard.owner_user_id).where(
        StatisticsBoard.id == board_id, StatisticsBoard.organization_id == org_id,
        or_(StatisticsBoard.owner_user_id == actor.user.id, StatisticsBoard.shared))).first()
    if found is None:
        raise problem(status.HTTP_404_NOT_FOUND, "not_found", "Board not found.")
    return found[0], found[1]


def owned(db: Session, org_id: uuid.UUID, actor: Actor, board_id: uuid.UUID) -> StatisticsBoard:
    board, _ = visible(db, org_id, actor, board_id)
    if board.owner_user_id != actor.user.id:
        raise problem(status.HTTP_403_FORBIDDEN, "not_owner",
                      "Only the person who made this board can change it. Save a copy to make your own.")
    return board


def summary(board: StatisticsBoard) -> dict[str, Any]:
    return {"name": board.name, "shared": board.shared, "items": len(board.definition.get("items", []))}


@router.get("", response_model=list[BoardOut])
def list_boards(org_id: uuid.UUID, actor: Actor = Depends(get_actor), db: Session = Depends(get_db)):
    """This person's boards and those shared with them, most recently changed first"""
    get_organization(db, org_id)
    authorize(db, actor, Action.VIEW_STATISTICS, org_id)
    rows = db.execute(select(StatisticsBoard, User).join(User, User.id == StatisticsBoard.owner_user_id).where(
        StatisticsBoard.organization_id == org_id,
        or_(StatisticsBoard.owner_user_id == actor.user.id, StatisticsBoard.shared))
        .order_by(StatisticsBoard.updated_at.desc())).all()
    return [out(board, owner, actor) for board, owner in rows]


@router.get("/{board_id}", response_model=BoardOut)
def get_board(org_id: uuid.UUID, board_id: uuid.UUID, actor: Actor = Depends(get_actor),
              db: Session = Depends(get_db)):
    get_organization(db, org_id)
    authorize(db, actor, Action.VIEW_STATISTICS, org_id)
    return out(*visible(db, org_id, actor, board_id), actor)


@router.post("", response_model=BoardOut, status_code=status.HTTP_201_CREATED)
def create_board(org_id: uuid.UUID, body: BoardIn, request: Request, actor: Actor = Depends(get_actor),
                 db: Session = Depends(get_db)):
    get_organization(db, org_id)
    role = authorize(db, actor, Action.VIEW_STATISTICS, org_id)
    count = db.scalar(select(func.count()).select_from(StatisticsBoard).where(
        StatisticsBoard.organization_id == org_id, StatisticsBoard.owner_user_id == actor.user.id))
    if count >= MAX_BOARDS:
        raise problem(status.HTTP_409_CONFLICT, "too_many_boards",
                      f"You have {MAX_BOARDS} boards, the most one person keeps. Delete one first.")
    board = StatisticsBoard(organization_id=org_id, owner_user_id=actor.user.id, name=body.name,
                            definition=body.definition.model_dump(mode="json"), shared=body.shared)
    db.add(board)
    db.flush()
    audit.record(db, "statistics_board.created", entity_type="statistics_board", entity_id=board.id,
                 actor_user_id=actor.user.id, organization_id=org_id, acting_role=role, after=summary(board),
                 ip=client_ip(request))
    db.commit()
    db.refresh(board)
    return out(board, actor.user, actor)


@router.put("/{board_id}", response_model=BoardOut)
def update_board(org_id: uuid.UUID, board_id: uuid.UUID, body: BoardIn, request: Request,
                 actor: Actor = Depends(get_actor), db: Session = Depends(get_db)):
    get_organization(db, org_id)
    role = authorize(db, actor, Action.VIEW_STATISTICS, org_id)
    board = owned(db, org_id, actor, board_id)
    before = summary(board)
    board.name, board.shared = body.name, body.shared
    board.definition = body.definition.model_dump(mode="json")
    board.updated_at = func.now()
    audit.record(db, "statistics_board.updated", entity_type="statistics_board", entity_id=board.id,
                 actor_user_id=actor.user.id, organization_id=org_id, acting_role=role, before=before,
                 after=summary(board), ip=client_ip(request))
    db.commit()
    db.refresh(board)
    return out(board, actor.user, actor)


@router.delete("/{board_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_board(org_id: uuid.UUID, board_id: uuid.UUID, request: Request, actor: Actor = Depends(get_actor),
                 db: Session = Depends(get_db)) -> Response:
    get_organization(db, org_id)
    role = authorize(db, actor, Action.VIEW_STATISTICS, org_id)
    board = owned(db, org_id, actor, board_id)
    audit.record(db, "statistics_board.deleted", entity_type="statistics_board", entity_id=board.id,
                 actor_user_id=actor.user.id, organization_id=org_id, acting_role=role, before=summary(board),
                 ip=client_ip(request))
    db.delete(board)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
