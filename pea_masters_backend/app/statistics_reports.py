"""Reports (Administration → Statistics → Report): pages of visuals someone lays out themselves, like in Power BI.

A report keeps its layout, never figures: whoever opens it sees it filled in with the people they may see. It belongs
to whoever made it. They work on a draft; publishing lets the organization's other Admins and Coordinators open the
report as it was then, until it's published again or taken back. Every change is in the audit log."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import audit
from app.auth.sessions import client_ip
from app.authz import Action, Actor, authorize, get_actor, get_organization
from app.db import get_db
from app.errors import problem
from app.models import StatisticsReport, User

router = APIRouter(prefix="/api/v1/orgs/{org_id}/statistics/reports", tags=["statistics"])

PLOTS = {"histogram", "box", "qq", "bars", "scatter", "means", "heatmap", "line", "stacked", "shares", "grouped",
         "violin", "strip", "density", "cumulative", "medians", "slope", "change", "matrix", "pairs", "coefficients",
         "residuals", "interaction", "biplot", "scree", "loadings", "clusters", "profiles"}
METHODS = {"correlation", "regression", "anova", "pca", "clusters"}
COLUMNS = 12
MAX_REPORTS = 50  # per person
Colour = Literal["blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red"]
Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
Key = Annotated[str, StringConstraints(min_length=1, max_length=80)]
Value = Annotated[str, StringConstraints(max_length=300)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Filter(Strict):
    field: Key
    values: list[Value] | None = Field(None, max_length=500)
    min: float | None = None
    max: float | None = None


class Condition(Strict):
    field: Key
    op: Literal["is", "not", "least", "most"]
    value: Value


class Measure(Strict):
    id: Id
    name: str = Field(min_length=1, max_length=80)
    agg: Literal["count", "sum", "mean", "median", "min", "max", "sd", "share"]
    field: Key | None = None
    where: Condition | None = None

    @model_validator(mode="after")
    def _check(self) -> "Measure":
        if self.agg == "share" and self.where is None:
            raise ValueError("A share needs its condition")
        if self.agg not in ("count", "share") and self.field is None:
            raise ValueError("Choose the number to work out")
        return self


class Source(Strict):
    """What an analysis is worked out from, again each time the report is opened"""
    kind: Literal["univariate", "bivariate", "periods", "multivariate"]
    x: Annotated[str, StringConstraints(min_length=1, max_length=160)]  # "multivariate": the method
    y: str | None = Field(None, max_length=160)  # "multivariate": what it explains
    variables: list[Annotated[str, StringConstraints(min_length=1, max_length=160)]] = Field(default_factory=list,
                                                                                            max_length=12)
    clusters: int | None = Field(None, ge=2, le=6)
    impute: bool = False
    # "periods": the period (and its form) compared with the report's own
    other_period_id: uuid.UUID | None = None
    other_form_ref: str | None = Field(None, max_length=64)

    @model_validator(mode="after")
    def _check(self) -> "Source":
        if self.kind == "bivariate" and not self.y:
            raise ValueError("A two-variable analysis needs both variables")
        if self.kind == "multivariate" and (self.x not in METHODS or not self.variables):
            raise ValueError("An analysis of several variables needs its method and variables")
        if self.kind == "periods" and not (self.other_period_id and self.other_form_ref):
            raise ValueError("A comparison needs the other period and its form")
        return self


class Visual(Strict):
    id: Id
    type: Literal["card", "bar", "stacked", "histogram", "box", "violin", "strip", "scatter", "heatmap", "table",
                  "slicer", "text", "test", "section", "analysis"]
    title: str = Field("", max_length=120)
    x: Key | None = None
    y: Key | None = None
    measures: list[Id] = Field(default_factory=list, max_length=6)
    mode: Literal["grouped", "stacked", "shares"] = "stacked"
    minimum: bool = False  # draw the form's minimum
    text: str = Field("", max_length=4000)
    note: str = Field("", max_length=2000)
    section: Literal["figures", "distribution", "groups", "parts", "statuses", "items", "person",
                     "person-chart"] | None = None  # "section": which of the Overview's
    source: Source | None = None  # "analysis"
    plot: str | None = Field(None, max_length=20)
    colour: Colour | None = None  # none: the report's
    left: int = Field(0, ge=0, lt=COLUMNS)
    top: int = Field(0, ge=0, le=500)
    width: int = Field(6, ge=2, le=COLUMNS)
    height: int = Field(7, ge=2, le=30)
    filters: list[Filter] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def _inside(self) -> "Visual":
        if self.left + self.width > COLUMNS:
            raise ValueError("A visual doesn't fit on the page")
        if (self.type == "section") != (self.section is not None) or (self.type == "analysis") != (
                self.source is not None):
            raise ValueError("A section or analysis needs what it shows")
        if self.plot is not None and self.plot not in PLOTS:
            raise ValueError("Unknown plot")
        return self


class Page(Strict):
    id: Id
    name: str = Field(min_length=1, max_length=60)
    drill: Literal["faculty", "department", "person"] | None = None  # opened from a chosen one of these
    visuals: list[Visual] = Field(default_factory=list, max_length=20)
    filters: list[Filter] = Field(default_factory=list, max_length=10)


class Choice(Strict):
    visual: Id
    field: Key
    values: list[Value] = Field(max_length=500)


class Bookmark(Strict):
    id: Id
    name: str = Field(min_length=1, max_length=60)
    page: Id
    choices: list[Choice] = Field(default_factory=list, max_length=20)
    carried: list[Filter] = Field(default_factory=list, max_length=10)


class Definition(Strict):
    period_id: uuid.UUID | None = None
    form_ref: str | None = Field(None, max_length=64)
    include: Literal["approved", "submitted", "sent"] = "submitted"
    level: Literal["university", "faculty", "department", "person"] = "university"
    unit_id: uuid.UUID | None = None  # the faculty or department of those levels
    person_id: uuid.UUID | None = None
    language: Literal["en", "ka"] = "en"
    colour: Colour | None = None  # none: the theme's
    pages: list[Page] = Field(min_length=1, max_length=12)
    filters: list[Filter] = Field(default_factory=list, max_length=10)
    measures: list[Measure] = Field(default_factory=list, max_length=30)
    bookmarks: list[Bookmark] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def _ids(self) -> "Definition":
        for ids in ([p.id for p in self.pages], [v.id for p in self.pages for v in p.visuals],
                    [m.id for m in self.measures], [b.id for b in self.bookmarks]):
            if len(ids) != len(set(ids)):
                raise ValueError("Two parts of the report have the same id")
        return self


class ReportIn(Strict):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    definition: Definition


class ReportBrief(BaseModel):
    id: uuid.UUID
    name: str
    owner_name: str
    mine: bool
    pages: int
    published_at: datetime | None
    changed_since: bool  # the owner's draft differs from what's published
    updated_at: datetime


class ReportOut(ReportBrief):
    definition: Definition


def allowed(db: Session, actor: Actor, org_id: uuid.UUID) -> str:
    get_organization(db, org_id)
    return authorize(db, actor, Action.VIEW_STATISTICS, org_id)


def shown(report: StatisticsReport, actor: Actor) -> dict[str, Any]:
    """The owner works on the draft; everyone else sees what was published"""
    return report.definition if report.owner_user_id == actor.user.id else report.published["definition"]


def brief(report: StatisticsReport, owner: User, actor: Actor) -> dict[str, Any]:
    mine = report.owner_user_id == actor.user.id
    published = report.published
    return {
        "id": report.id, "name": report.name if mine else published["name"], "owner_name": owner.display_name,
        "mine": mine, "pages": len(shown(report, actor)["pages"]), "published_at": report.published_at,
        "changed_since": bool(mine and published and published != {"name": report.name,
                                                                   "definition": report.definition}),
        "updated_at": report.updated_at if mine else report.published_at}


def out(report: StatisticsReport, owner: User, actor: Actor) -> ReportOut:
    return ReportOut(**brief(report, owner, actor), definition=Definition.model_validate(shown(report, actor)))


def readable(org_id: uuid.UUID, actor: Actor):
    return select(StatisticsReport, User).join(User, User.id == StatisticsReport.owner_user_id).where(
        StatisticsReport.organization_id == org_id,
        or_(StatisticsReport.owner_user_id == actor.user.id, StatisticsReport.published_at.is_not(None)))


def find(db: Session, org_id: uuid.UUID, actor: Actor, report_id: uuid.UUID) -> tuple[StatisticsReport, User]:
    found = db.execute(readable(org_id, actor).where(StatisticsReport.id == report_id)).first()
    if found is None:
        raise problem(status.HTTP_404_NOT_FOUND, "not_found", "Report not found.")
    return found[0], found[1]


def owned(db: Session, org_id: uuid.UUID, actor: Actor, report_id: uuid.UUID) -> StatisticsReport:
    report, _ = find(db, org_id, actor, report_id)
    if report.owner_user_id != actor.user.id:
        raise problem(status.HTTP_403_FORBIDDEN, "not_owner",
                      "Only the person who made this report can change it. Make a copy to change it yourself.")
    return report


def record(db: Session, what: str, report: StatisticsReport, actor: Actor, role: str, request: Request,
           before: dict[str, Any] | None = None, after: dict[str, Any] | None = None) -> None:
    audit.record(db, f"statistics_report.{what}", entity_type="statistics_report", entity_id=report.id,
                 actor_user_id=actor.user.id, organization_id=report.organization_id, acting_role=role, before=before,
                 after=after, ip=client_ip(request))


def summary(report: StatisticsReport) -> dict[str, Any]:
    pages = report.definition["pages"]
    return {"name": report.name, "pages": len(pages), "visuals": sum(len(p["visuals"]) for p in pages),
            "published": report.published_at is not None}


@router.get("", response_model=list[ReportBrief])
def list_reports(org_id: uuid.UUID, actor: Actor = Depends(get_actor), db: Session = Depends(get_db)):
    """This person's reports and the published ones, most recently changed first"""
    allowed(db, actor, org_id)
    return sorted((ReportBrief(**brief(report, owner, actor)) for report, owner in db.execute(readable(org_id, actor))),
                  key=lambda r: r.updated_at, reverse=True)


@router.get("/{report_id}", response_model=ReportOut)
def get_report(org_id: uuid.UUID, report_id: uuid.UUID, actor: Actor = Depends(get_actor),
               db: Session = Depends(get_db)):
    allowed(db, actor, org_id)
    return out(*find(db, org_id, actor, report_id), actor)


@router.post("", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_report(org_id: uuid.UUID, body: ReportIn, request: Request, actor: Actor = Depends(get_actor),
                  db: Session = Depends(get_db)):
    role = allowed(db, actor, org_id)
    count = db.scalar(select(func.count()).select_from(StatisticsReport).where(
        StatisticsReport.organization_id == org_id, StatisticsReport.owner_user_id == actor.user.id))
    if count >= MAX_REPORTS:
        raise problem(status.HTTP_409_CONFLICT, "too_many_reports",
                      f"You have {MAX_REPORTS} reports, the most one person keeps. Delete one first.")
    report = StatisticsReport(organization_id=org_id, owner_user_id=actor.user.id, name=body.name,
                              definition=body.definition.model_dump(mode="json"))
    db.add(report)
    db.flush()
    record(db, "created", report, actor, role, request, after=summary(report))
    db.commit()
    db.refresh(report)
    return out(report, actor.user, actor)


@router.put("/{report_id}", response_model=ReportOut)
def update_report(org_id: uuid.UUID, report_id: uuid.UUID, body: ReportIn, request: Request,
                  actor: Actor = Depends(get_actor), db: Session = Depends(get_db)):
    """Saves the owner's draft; what's published stays as it was"""
    role = allowed(db, actor, org_id)
    report = owned(db, org_id, actor, report_id)
    before = summary(report)
    report.name, report.definition = body.name, body.definition.model_dump(mode="json")
    report.updated_at = func.now()
    record(db, "updated", report, actor, role, request, before=before, after=summary(report))
    db.commit()
    db.refresh(report)
    return out(report, actor.user, actor)


@router.post("/{report_id}/publish", response_model=ReportOut)
def publish_report(org_id: uuid.UUID, report_id: uuid.UUID, request: Request, actor: Actor = Depends(get_actor),
                   db: Session = Depends(get_db)):
    role = allowed(db, actor, org_id)
    report = owned(db, org_id, actor, report_id)
    report.published = {"name": report.name, "definition": report.definition}
    report.published_at = func.now()
    record(db, "published", report, actor, role, request, after={**summary(report), "published": True})
    db.commit()
    db.refresh(report)
    return out(report, actor.user, actor)


@router.delete("/{report_id}/publish", response_model=ReportOut)
def unpublish_report(org_id: uuid.UUID, report_id: uuid.UUID, request: Request, actor: Actor = Depends(get_actor),
                     db: Session = Depends(get_db)):
    role = allowed(db, actor, org_id)
    report = owned(db, org_id, actor, report_id)
    report.published = report.published_at = None
    record(db, "unpublished", report, actor, role, request, after=summary(report))
    db.commit()
    db.refresh(report)
    return out(report, actor.user, actor)


@router.delete("/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_report(org_id: uuid.UUID, report_id: uuid.UUID, request: Request, actor: Actor = Depends(get_actor),
                  db: Session = Depends(get_db)) -> Response:
    role = allowed(db, actor, org_id)
    report = owned(db, org_id, actor, report_id)
    record(db, "deleted", report, actor, role, request, before=summary(report))
    db.delete(report)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
