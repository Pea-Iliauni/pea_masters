"""Comparing two evaluation periods (Administration → Statistics → Compare periods).

Both periods are built the same way as any evaluation set (app/statistics.py), so a Coordinator still sees only the
Researchers they coordinate. The earlier period is always "before", the later "now", whichever was chosen first.

The main question is whether the same people changed, so the tests are paired: only people with the value in both
periods count. Everyone's figures are shown next to them, since people who join or leave also move a median. Testing
many values at once finds "changes" by luck, so the table's p values are corrected (Holm)."""

import uuid
from typing import Any, Literal

import numpy as np
from fastapi import APIRouter, Depends, status
from pydantic import Field
from scipy import stats as sps
from sqlalchemy.orm import Session

from app.authz import Actor, get_actor
from app.db import get_db
from app.errors import problem
from app.evaluations import to_out
from app.statistics import (
    ALPHA,
    SMALL,
    Dataset,
    SetIn,
    _round,
    allowed,
    box_of,
    build_dataset,
    numbers,
    p_text,
)

router = APIRouter(prefix="/api/v1/orgs/{org_id}/statistics", tags=["statistics"])


def paired_test(before: np.ndarray, now: np.ndarray) -> dict[str, Any]:
    """Whether the same people's values changed: paired t-test when the changes look normal, otherwise Wilcoxon's"""
    change = now - before
    n = len(change)
    out: dict[str, Any] = {"n": n, "p": None, "tests": [], "effect": None}
    if n < 3:
        out["verdict"] = "At least 3 people with a value in both periods are needed for a test."
        return out
    if not change.any():
        out["verdict"] = f"None of the {n} people's values changed."
        return out
    # The same change for everyone has no spread, and a t-test divides by it
    spread = float(np.ptp(change)) > 1e-9
    sd = float(change.std(ddof=1)) if spread else 0.0
    normal = spread and bool(sps.shapiro(change).pvalue >= ALPHA)
    wilcoxon = sps.wilcoxon(now, before)
    p = float(wilcoxon.pvalue)
    if spread:
        t = sps.ttest_rel(now, before)
        out["tests"].append({"name": "Paired t-test", "statistic": _round(t.statistic), "p": _round(t.pvalue, 4),
                             "used": normal})
        if normal:
            p = float(t.pvalue)
        d = float(change.mean()) / sd
        size = "negligible" if abs(d) < 0.2 else "small" if abs(d) < 0.5 else "medium" if abs(d) < 0.8 else "large"
        out["effect"] = {"name": "Cohen's d (paired)", "value": _round(d), "size": size}
    out["tests"].append({"name": "Wilcoxon signed-rank", "statistic": _round(wilcoxon.statistic),
                         "p": _round(wilcoxon.pvalue, 4), "used": not normal})
    out["p"] = p
    if p >= ALPHA:
        found = f"No clear change ({p_text(p)}): differences like these could be chance."
    else:
        average = float(change.mean())
        found = (f"The values {'rose' if average > 0 else 'fell'} by {abs(average):.1f} on average ({p_text(p)}): "
                 "unlikely to be chance.")
    used = "Paired t-test" if normal else "Wilcoxon signed-rank test"
    why = "the changes look normal" if normal else "the changes don't look normal"
    effect = f" Effect size: {out['effect']['size']}." if out["effect"] else ""
    out["verdict"] = f"{found} {used}, chosen because {why}.{effect}"
    if not normal and np.count_nonzero(change) < 6:  # its smallest possible p is then above 0.05
        out["verdict"] += " With fewer than 6 people whose value changed, this test can't rule out chance."
    return out


def holm(ps: list[float]) -> list[float]:
    """p values corrected for testing several things at once (Holm–Bonferroni)"""
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    out, highest = [0.0] * len(ps), 0.0
    for rank, i in enumerate(order):
        highest = max(highest, min(1.0, ps[i] * (len(ps) - rank)))
        out[i] = highest
    return out


def minimum_change(pairs: list[tuple[dict, dict]]) -> dict[str, Any] | None:
    """How many of the same people meet the form's total minimum, before and now (exact McNemar test)"""
    key = "meets_minimum"
    both = [(b[key], n[key]) for b, n in pairs if b.get(key) is not None and n.get(key) is not None]
    if not both:
        return None
    gained = sum(1 for pair in both if pair == ("No", "Yes"))
    lost = sum(1 for pair in both if pair == ("Yes", "No"))
    p = float(sps.binomtest(gained, gained + lost).pvalue) if gained + lost else None
    return {"n": len(both), "before": _round(100 * sum(b == "Yes" for b, _ in both) / len(both), 1),
            "now": _round(100 * sum(n == "Yes" for _, n in both) / len(both), 1),
            "gained": gained, "lost": lost, "p": _round(p, 4)}


def warnings_for(before: Dataset, now: Dataset, forms: tuple[str, str], paired: int) -> list[str]:
    out = []
    if forms[0] != forms[1]:
        out.append("The two periods use different forms, so their points may not mean the same.")
    elif before.parts and now.parts:
        limits = [{p["id"]: (p.get("min"), p.get("cap")) for p in d.parts} for d in (before, now)]
        items = [set(d.items) for d in (before, now)]
        if limits[0] != limits[1] or items[0] != items[1] or before.total_minimum != now.total_minimum:
            out.append("The form changed between the two periods, so part of a change can come from the form itself.")
    out += [f"“{d.period.name}” hasn't closed yet, so its figures can still change." for d in (before, now)
            if to_out(d.period).status != "closed"]
    if paired < SMALL:
        out.append(f"Only {paired} {'person has' if paired == 1 else 'people have'} this value in both periods: "
                   "treat these figures with care.")
    return out


def compare_periods(before: Dataset, now: Dataset, measure: str, level: str) -> dict[str, Any]:
    labels = {v.key: v.label for v in now.variables if v.kind == "number"}
    shared = {v.key for v in before.variables if v.kind == "number"} & set(labels)
    if measure not in shared:
        raise problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "unknown_variable",
                      "Choose a number that both periods have.")
    earlier = {r["person_id"]: r for r in before.rows}
    pairs = [(earlier[r["person_id"]], r) for r in now.rows if r["person_id"] in earlier]

    measures = []
    for key in (k for k in labels if k in shared):
        a = np.array([(b[key], n[key]) for b, n in pairs if b.get(key) is not None and n.get(key) is not None],
                     float).reshape(-1, 2)
        all_before, all_now = numbers(before.rows, key), numbers(now.rows, key)
        measures.append({
            "key": key, "label": labels[key], "n": len(a), "p": paired_test(a[:, 0], a[:, 1])["p"],
            "p_corrected": None,
            "before": _round(np.median(a[:, 0])) if len(a) else None,
            "now": _round(np.median(a[:, 1])) if len(a) else None,
            "change": _round((a[:, 1] - a[:, 0]).mean()) if len(a) else None,
            "all_before": _round(np.median(all_before)) if len(all_before) else None,
            "all_before_n": len(all_before),
            "all_now": _round(np.median(all_now)) if len(all_now) else None, "all_now_n": len(all_now)})
    tested = [m for m in measures if m["p"] is not None]
    for m, corrected in zip(tested, holm([m["p"] for m in tested]), strict=True):
        m["p"], m["p_corrected"] = _round(m["p"], 4), _round(corrected, 4)

    people = [{"id": n["person_id"], "name": n["name"], "department": n["department"], "faculty": n["faculty"],
               "before": b[measure], "now": n[measure], "change": _round(n[measure] - b[measure])}
              for b, n in pairs if b.get(measure) is not None and n.get(measure) is not None]
    people.sort(key=lambda p: (-p["change"], p["name"]))
    first, second = np.array([p["before"] for p in people], float), np.array([p["now"] for p in people], float)
    # One level down, by where each person is in the later period
    group = {"university": "faculty", "faculty": "department"}.get(level)
    groups = []
    for name in sorted({p[group] for p in people}) if group else []:
        mine = [p for p in people if p[group] == name]
        groups.append({"label": name, "n": len(mine), "before": _round(np.median([p["before"] for p in mine])),
                       "now": _round(np.median([p["now"] for p in mine])),
                       "change": _round(np.mean([p["change"] for p in mine]))})
    result = paired_test(first, second)
    return {
        "kind": "periods", "x": measure, "y": None, "x_label": labels[measure], "y_label": None,
        "n": result["n"], "tests": result["tests"], "effect": result["effect"],
        "verdict": result["verdict"] if people else "Nobody has this value in both periods.",
        "people": people, "both": len(pairs), "only_before": len(before.rows) - len(pairs),
        "only_now": len(now.rows) - len(pairs),
        "boxes": [{"label": d.period.name, "n": len(v), "box": box_of(v)} for d, v in ((before, first), (now, second))]
        if people else [],
        "rose": int((second > first).sum()), "fell": int((second < first).sum()),
        "same": int((second == first).sum()),
        "by": group, "groups": groups, "measures": measures, "meets": minimum_change(pairs)}


class CompareIn(SetIn):
    other_period_id: uuid.UUID
    other_form_ref: str = Field(min_length=1, max_length=64)
    measure: str = Field("score", min_length=1, max_length=80)
    level: Literal["university", "faculty", "department", "person"] = "university"


@router.post("/compare")
def compare_endpoint(org_id: uuid.UUID, body: CompareIn, actor: Actor = Depends(get_actor),
                     db: Session = Depends(get_db)) -> dict[str, Any]:
    """The same people in two periods: what changed, and whether it's more than chance"""
    role = allowed(db, actor, org_id)
    if body.period_id == body.other_period_id:
        raise problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "same_period", "Choose two different periods.")
    chosen = SetIn(period_id=body.period_id, form_ref=body.form_ref, include=body.include, unit_ids=body.unit_ids,
                   person_ids=body.person_ids)
    other = chosen.model_copy(update={"period_id": body.other_period_id, "form_ref": body.other_form_ref})
    sets = [(build_dataset(db, org_id, actor, role, s), s.form_ref) for s in (chosen, other)]
    (before, before_form), (now, now_form) = sorted(
        sets, key=lambda s: (s[0].period.starts_on, s[0].period.ends_on, str(s[0].period.id)))
    result = compare_periods(before, now, body.measure, body.level)
    return {**result, "before": to_out(before.period), "now": to_out(now.period),
            "warnings": warnings_for(before, now, (before_form, now_form), len(result["people"]))}
