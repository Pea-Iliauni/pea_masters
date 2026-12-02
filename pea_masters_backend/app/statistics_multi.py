"""Several variables at once (Administration → Statistics → Analyse → Several variables): the correlation matrix,
regression, two-way ANOVA, principal components and k-means clusters.

Only people with every chosen value count, unless missing numbers are filled with the median (which is said). The
results are the same each time: k-means starts from fixed random starts. Everything is a description of these people;
none of it shows causes."""

import math
import uuid
import warnings
from collections import Counter
from typing import Annotated, Any, Literal

import numpy as np
from fastapi import APIRouter, Depends, status
from pydantic import Field, StringConstraints
from scipy import stats as sps
from scipy.cluster.vq import kmeans2
from scipy.spatial.distance import cdist
from sqlalchemy.orm import Session

from app.authz import Actor, get_actor
from app.db import get_db
from app.errors import problem
from app.statistics import ALPHA, SMALL, Dataset, SetIn, _round, allowed, build_dataset, derive, p_text
from app.statistics_periods import holm

router = APIRouter(prefix="/api/v1/orgs/{org_id}/statistics", tags=["statistics"])

Method = Literal["correlation", "regression", "anova", "pca", "clusters"]
OTHER = "Other (small groups)"


def invalid(message: str):
    return problem(status.HTTP_422_UNPROCESSABLE_CONTENT, "choose_variables", message)


# ---------- the people and values an analysis uses ----------

class Frame:
    """The chosen columns for the people who have them"""

    def __init__(self, data: Dataset, number_keys: list[str], category_keys: list[str], impute: bool):
        self.labels = {v.key: v.label for v in data.variables}
        self.warnings: list[str] = []
        self.filled = 0
        rows = [r for r in data.rows if all(r.get(k) is not None for k in category_keys)]
        medians = {}
        if impute:  # only people who submitted: someone without a score isn't a median person
            rows = [r for r in rows if r.get("score") is not None]
            for key in number_keys:
                known = [r[key] for r in rows if r.get(key) is not None]
                if known:
                    medians[key] = float(np.median(known))
        kept = [r for r in rows if all(r.get(k) is not None or k in medians for k in number_keys)]
        self.filled = sum(1 for r in kept for k in number_keys if r.get(k) is None)
        self.left_out = len(data.rows) - len(kept)
        self.rows = kept
        self.numbers = {k: np.array([r[k] if r.get(k) is not None else medians[k] for r in kept], float)
                        for k in number_keys}
        self.categories = {k: [r[k] for r in kept] for k in category_keys}

    @property
    def n(self) -> int:
        return len(self.rows)

    def drop_constant(self) -> list[str]:
        """The numbers that vary; the others are named in a warning"""
        out = []
        for key, values in self.numbers.items():
            if self.n and np.ptp(values) > 1e-9:
                out.append(key)
            elif self.n:
                self.warnings.append(f"{self.labels[key]} is the same for everyone, so it's left out.")
        return out

    def base(self) -> dict[str, Any]:
        return {"n": self.n, "left_out": self.left_out, "filled": self.filled, "warnings": self.warnings}


def standardized(frame: Frame, keys: list[str]) -> np.ndarray:
    matrix = np.column_stack([frame.numbers[k] for k in keys])
    return (matrix - matrix.mean(0)) / matrix.std(0, ddof=1)


def need(frame: Frame, keys: list[str], people: int, variables: int) -> None:
    if len(keys) < variables:
        raise invalid(f"Choose at least {variables} numbers that aren't the same for everyone.")
    if frame.n < people:
        raise invalid(f"Only {frame.n} people have all these values; at least {people} are needed.")
    if frame.n < 5 * len(keys):
        frame.warnings.append(f"{frame.n} people for {len(keys)} variables is few: patterns can be chance.")


# ---------- correlation matrix ----------

def correlation_matrix(frame: Frame) -> dict[str, Any]:
    keys = frame.drop_constant()
    need(frame, keys, 4, 2)
    k = len(keys)
    rho, pearson, ps = np.eye(k), np.eye(k), []
    pairs = [(i, j) for i in range(k) for j in range(i + 1, k)]
    for i, j in pairs:
        a, b = frame.numbers[keys[i]], frame.numbers[keys[j]]
        s = sps.spearmanr(a, b)
        rho[i, j] = rho[j, i] = s.statistic
        pearson[i, j] = pearson[j, i] = sps.pearsonr(a, b).statistic
        ps.append(float(s.pvalue))
    found = [{"a": frame.labels[keys[i]], "b": frame.labels[keys[j]], "rho": _round(rho[i, j]),
              "pearson": _round(pearson[i, j]), "p": _round(p, 4)}
             for (i, j), p in zip(pairs, holm(ps), strict=True)]
    found.sort(key=lambda f: -abs(f["rho"]))
    clear = [f for f in found if f["p"] < ALPHA]
    same = [f for f in found if abs(f["rho"]) >= 0.9]
    if clear:
        top = clear[0]
        verdict = (f"{len(clear)} of {len(found)} pairs are related more than chance explains. The strongest: "
                   f"{top['a']} and {top['b']} (ρ = {top['rho']:.2f}).")
    else:
        verdict = f"None of the {len(found)} pairs is clearly related."
    frame.warnings += [f"{f['a']} and {f['b']} say almost the same thing (ρ = {f['rho']:.2f})." for f in same[:5]]
    return {"variables": [frame.labels[c] for c in keys], "matrix": [[_round(v) for v in row] for row in rho],
            "pairs": found, "verdict": verdict + " A relationship isn't a cause.",
            "points": [{"name": r["name"], "values": [_round(frame.numbers[c][i]) for c in keys]}
                       for i, r in enumerate(frame.rows)]}


# ---------- linear models ----------

def grouped(values: list[str], minimum: int = SMALL) -> list[str]:
    """Categories with too few people to estimate are put together, unless none would be left to compare"""
    counts = Counter(values)
    small = [c for c, n in counts.items() if n < minimum]
    if len(small) < 2 or len(small) == len(counts):
        return list(values)
    return [OTHER if v in small else v for v in values]


def dummies(values: list[str]) -> tuple[str, list[str], np.ndarray]:
    """Yes/no columns for every category but the biggest, which the others are compared with"""
    counts = Counter(values)
    order = sorted(counts, key=lambda c: (-counts[c], c))
    columns = [np.array([v == c for v in values], float) for c in order[1:]]
    return order[0], order[1:], np.column_stack(columns) if columns else np.empty((len(values), 0))


def sse(design: np.ndarray, y: np.ndarray) -> tuple[float, int]:
    """What a model leaves unexplained, and how many free columns it has"""
    beta, _, rank, _ = np.linalg.lstsq(design, y, rcond=None)
    residual = y - design @ beta
    return float(residual @ residual), int(rank)


def regression(frame: Frame, outcome: str, predictors: list[str]) -> dict[str, Any]:
    y = frame.numbers[outcome]
    varying = frame.drop_constant()
    if outcome not in varying:
        raise invalid("The value to explain is the same for everyone.")
    columns: list[tuple[str, str, np.ndarray]] = []  # (variable, label, values)
    references = []
    for key in predictors:
        if key in frame.numbers:
            if key in varying:
                columns.append((key, frame.labels[key], frame.numbers[key]))
            continue
        base, others, matrix = dummies(grouped(frame.categories[key]))
        references.append(f"{frame.labels[key]}: compared with {base}")
        columns += [(key, f"{frame.labels[key]}: {name}", matrix[:, i]) for i, name in enumerate(others)]
    # Columns that repeat the ones before them can't be told apart
    design = np.ones((frame.n, 1))
    kept = []
    for column in columns:
        values = column[2]
        spread = values.std()
        trial = np.column_stack([design, (values - values.mean()) / spread if spread else values])
        if np.linalg.matrix_rank(trial, tol=1e-6 * math.sqrt(frame.n)) == trial.shape[1]:
            design = trial
            kept.append(column)
        else:
            frame.warnings.append(f"{column[1]} repeats the other variables, so it's left out.")
    k = len(kept)
    if not k:
        raise invalid("Choose something that can explain the value: these are the same for everyone.")
    if frame.n < k + 4:
        raise invalid(f"Only {frame.n} people have all these values; with {k} things to estimate, at least {k + 4} "
                      "are needed.")
    if frame.n < 10 * k:
        frame.warnings.append(f"{frame.n} people for {k} estimates is few (10 for each is a good rule): treat the "
                              "result with care.")
    design = np.column_stack([np.ones(frame.n), *[c[2] for c in kept]])
    beta = np.linalg.lstsq(design, y, rcond=None)[0]
    fitted = design @ beta
    residual = y - fitted
    df = frame.n - k - 1
    total = float(((y - y.mean()) ** 2).sum())
    unexplained = float(residual @ residual)
    r2 = 1 - unexplained / total
    exact = r2 > 0.9999
    if exact:
        frame.warnings.append("These variables give the value exactly: it's probably calculated from them, so this "
                              "explains nothing new. The p values mean nothing here.")
    variance = max(unexplained / df, 1e-12)
    inverse = np.linalg.pinv(design.T @ design)
    se = np.sqrt(np.maximum(np.diag(inverse) * variance, 0))
    half = sps.t.ppf(0.975, df)
    hat = np.clip(np.einsum("ij,jk,ik->i", design, inverse, design), 0, 1)
    coefficients = []
    for i, (key, label, values) in enumerate(kept, start=1):
        others = np.delete(design, i, axis=1)
        left, _ = sse(others, values)
        own = float(((values - values.mean()) ** 2).sum())
        t = beta[i] / se[i] if se[i] else 0.0
        coefficients.append({
            "key": key, "label": label, "b": _round(beta[i], 4), "se": _round(se[i], 4), "t": _round(t),
            "p": _round(2 * sps.t.sf(abs(t), df), 4), "low": _round(beta[i] - half * se[i], 4),
            "high": _round(beta[i] + half * se[i], 4), "beta": _round(beta[i] * values.std() / y.std()),
            "vif": _round(own / left, 2) if left > 1e-9 * own else None})
    f = ((total - unexplained) / k) / variance
    p = float(sps.f.sf(f, k, df))
    # How well it predicts someone it hasn't seen: each person left out in turn
    predicted = None
    if (hat < 0.9999).all():
        predicted = 1 - float(((residual / (1 - hat)) ** 2).sum()) / total
    influential = []
    if not exact:
        cook = residual ** 2 / ((k + 1) * variance) * hat / np.maximum(1 - hat, 1e-9) ** 2
        for i in np.argsort(-cook)[:5]:
            if cook[i] > 4 / frame.n:
                mask = np.arange(frame.n) != i
                left, _ = sse(design[mask], y[mask])
                spread = float(((y[mask] - y[mask].mean()) ** 2).sum())
                influential.append({"name": frame.rows[i]["name"], "cook": _round(cook[i]),
                                    "r2_without": _round(1 - left / spread) if spread else None})
        shapiro = sps.shapiro(residual).pvalue
        if shapiro < ALPHA:
            frame.warnings.append(f"The errors don't look normal ({p_text(shapiro)}): the p values are rough.")
        squares = residual ** 2
        left, _ = sse(design, squares)
        spread = float(((squares - squares.mean()) ** 2).sum())
        breusch = float(sps.chi2.sf(frame.n * (1 - left / spread), k)) if spread else 1.0
        if breusch < ALPHA:
            frame.warnings.append(f"The errors are bigger for some people than others ({p_text(breusch)}): the p "
                                  "values are rough.")
        close = [c["label"] for c in coefficients if c["vif"] is not None and c["vif"] > 5]
        if close:
            frame.warnings.append("These overlap with the others, so their own effects are hard to tell apart: "
                                  + ", ".join(close) + ".")
        if predicted is not None and r2 - predicted > 0.2:
            frame.warnings.append("It fits these people much better than it predicts new ones, so it's partly fitting "
                                  "chance.")
    clear = [c for c in coefficients if c["p"] < ALPHA]
    names = ", ".join(c["label"] for c in sorted(clear, key=lambda c: -abs(c["beta"]))[:4])
    verdict = (f"Together they explain {100 * r2:.0f}% of the differences in {frame.labels[outcome]} ({p_text(p)}). "
               + (f"Clearly related, with the others held the same: {names}." if clear
                  else "None is clearly related on its own.") + " This isn't proof of a cause.")
    ordered = np.sort(residual / math.sqrt(variance))
    theory = sps.norm.ppf((np.arange(1, frame.n + 1) - 0.5) / frame.n)
    return {"outcome": frame.labels[outcome], "coefficients": coefficients, "intercept": _round(beta[0], 4),
            "references": references, "r2": _round(r2), "r2_adjusted": _round(1 - (1 - r2) * (frame.n - 1) / df),
            "r2_predicted": _round(predicted), "f": _round(f), "p": _round(p, 4), "verdict": verdict,
            "influential": influential,
            "residuals": [{"x": _round(a), "y": _round(b), "label": r["name"]}
                          for a, b, r in zip(fitted, residual, frame.rows, strict=True)],
            "qq": [{"x": _round(a), "y": _round(b)} for a, b in zip(theory, ordered, strict=True)]}


def two_way_anova(frame: Frame, outcome: str, first: str, second: str) -> dict[str, Any]:
    y = frame.numbers[outcome]
    a, b = grouped(frame.categories[first], 2), grouped(frame.categories[second], 2)
    if len(set(a)) < 2 or len(set(b)) < 2:
        raise invalid("Both categories need at least two groups.")
    if len(set(a)) > 8 or len(set(b)) > 8:
        raise invalid("Choose categories with at most 8 groups each.")
    if frame.n < 4 or np.ptp(y) < 1e-9:
        raise invalid("Too few people, or everyone has the same value.")
    one = np.ones((frame.n, 1))
    da, db = dummies(a)[2], dummies(b)[2]
    both = np.column_stack([one, da, db])
    crossed = np.column_stack([both, *[da[:, [i]] * db[:, [j]] for i in range(da.shape[1])
                                       for j in range(db.shape[1])]])
    full, rank = sse(crossed, y)
    df = frame.n - rank
    if df < 2:
        raise invalid("Too few people for this many combinations of groups.")
    main, main_rank = sse(both, y)
    without_a, rank_a = sse(np.column_stack([one, db]), y)
    without_b, rank_b = sse(np.column_stack([one, da]), y)
    variance = max(full / df, 1e-12)
    labels = (frame.labels[first], frame.labels[second])
    effects = []
    for name, extra, freedom in [(labels[0], without_a - main, main_rank - rank_a),
                                 (labels[1], without_b - main, main_rank - rank_b),
                                 (f"{labels[0]} and {labels[1]} together", main - full, rank - main_rank)]:
        if freedom < 1:  # the two categories are the same split, or no combination is left to compare
            effects.append({"label": name, "ss": None, "df": 0, "f": None, "p": None, "eta": None})
            continue
        extra = max(extra, 0.0)
        f = extra / freedom / variance
        effects.append({"label": name, "ss": _round(extra), "df": freedom, "f": _round(f),
                        "p": _round(sps.f.sf(f, freedom, df), 4), "eta": _round(extra / (extra + full))
                        if extra + full else None})
    effects.append({"label": "Not explained", "ss": _round(full), "df": df, "f": None, "p": None, "eta": None})
    cells = []
    for x in sorted(set(a)):
        for z in sorted(set(b)):
            values = y[[i for i in range(frame.n) if a[i] == x and b[i] == z]]
            if len(values):
                cells.append({"a": x, "b": z, "n": len(values), "mean": _round(values.mean()),
                              "sd": _round(values.std(ddof=1)) if len(values) > 1 else None})
    few = sum(1 for c in cells if c["n"] < SMALL)
    if few:
        frame.warnings.append(f"{few} of {len(cells)} combinations have fewer than {SMALL} people.")
    residual = y - crossed @ np.linalg.lstsq(crossed, y, rcond=None)[0]
    if np.ptp(residual) > 1e-9:
        shapiro = sps.shapiro(residual).pvalue
        if shapiro < ALPHA:
            frame.warnings.append(f"The errors don't look normal ({p_text(shapiro)}): the p values are rough.")
    groups = [y[[i for i in range(frame.n) if (a[i], b[i]) == (c["a"], c["b"])]] for c in cells if c["n"] > 1]
    if len(groups) > 1 and any(np.ptp(g) > 1e-9 for g in groups):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # tiny groups can have nothing to compare: handled below
            levene = float(sps.levene(*groups).pvalue)
        if levene < ALPHA:
            frame.warnings.append(f"Some combinations vary much more than others ({p_text(levene)}): the p values are "
                                  "rough.")
    together = effects[2]
    parts = []
    for effect in effects[:2]:
        if effect["p"] is None:
            parts.append(f"{effect['label']} can't be told apart from the other category.")
        else:
            parts.append(f"{effect['label']} {'matters' if effect['p'] < ALPHA else 'shows no clear difference'} "
                         f"({p_text(effect['p'])}).")
    if together["p"] is None:
        parts.append("There are no combinations left to compare.")
    elif together["p"] < ALPHA:
        parts.append(f"The effect of one depends on the other ({p_text(together['p'])}).")
    else:
        parts.append(f"There's no clear sign that one depends on the other ({p_text(together['p'])}).")
    return {"outcome": frame.labels[outcome], "factors": list(labels), "effects": effects, "cells": cells,
            "rows": sorted(set(a)), "columns": sorted(set(b)), "verdict": " ".join(parts)}


# ---------- principal components ----------

def components(z: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Explained shares, loadings (variable × component) and scores (person × component)"""
    u, s, vt = np.linalg.svd(z, full_matrices=False)
    variance = s ** 2 / (len(z) - 1)
    # A component's direction is arbitrary: its largest loading is made positive, so it's the same each time
    signs = np.sign(vt[np.arange(len(vt)), np.abs(vt).argmax(1)])
    signs[signs == 0] = 1
    vt = vt * signs[:, None]
    return variance / variance.sum(), vt.T * np.sqrt(variance), z @ vt.T


def pca(frame: Frame) -> dict[str, Any]:
    keys = frame.drop_constant()
    need(frame, keys, 5, 3)
    share, loadings, scores = components(standardized(frame, keys))
    count = min(5, int((share > 1e-9).sum()))
    labels = [frame.labels[k] for k in keys]
    shown = min(2, count)
    means = []
    for c in range(shown):
        strong = sorted(range(len(keys)), key=lambda i: -abs(loadings[i, c]))[:3]
        means.append(f"pattern {c + 1} is mostly " + ", ".join(
            f"{labels[i]}{' (the other way)' if loadings[i, c] < 0 else ''}" for i in strong))
    return {"variables": labels, "share": [_round(100 * v, 1) for v in share[:count]],
            "loadings": [[_round(v) for v in row[:count]] for row in loadings],
            "points": [{"name": r["name"], "faculty": r["faculty"], "department": r["department"],
                        "x": _round(scores[i, 0]), "y": _round(scores[i, 1]) if count > 1 else 0.0}
                       for i, r in enumerate(frame.rows)],
            "verdict": f"The first {'two patterns show' if shown == 2 else 'pattern shows'} "
                       f"{100 * share[:shown].sum():.0f}% of the differences between people: {'; '.join(means)}."}


# ---------- clusters ----------

def silhouette(z: np.ndarray, labels: np.ndarray) -> float:
    """How much closer people are to their own group than to the next one: -1 to 1"""
    distance = cdist(z, z)
    groups = sorted(set(labels.tolist()))
    values = []
    for i in range(len(z)):
        own = (labels == labels[i]) & (np.arange(len(z)) != i)
        if not own.any():
            values.append(0.0)
            continue
        a = distance[i, own].mean()
        b = min(distance[i, labels == g].mean() for g in groups if g != labels[i])
        values.append((b - a) / max(a, b) if max(a, b) else 0.0)
    return float(np.mean(values))


def kmeans(z: np.ndarray, k: int) -> np.ndarray | None:
    best, labels = math.inf, None
    for seed in range(25):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # a start that leaves a group empty is skipped below
            centres, found = kmeans2(z, k, iter=50, minit="++", rng=np.random.default_rng(seed))
        if len(set(found.tolist())) < k:
            continue
        inertia = float(((z - centres[found]) ** 2).sum())
        if inertia < best - 1e-9:
            best, labels = inertia, found
    return labels


def clusters(frame: Frame, wanted: int | None) -> dict[str, Any]:
    keys = frame.drop_constant()
    need(frame, keys, 6, 2)
    z = standardized(frame, keys)
    different = len(np.unique(z.round(9), axis=0))
    choices = [wanted] if wanted else range(2, min(6, frame.n // 2) + 1)
    tried = []
    for k in choices:
        labels = kmeans(z, k) if k <= different and k < frame.n else None
        if labels is not None:
            tried.append((silhouette(z, labels), k, labels))
    if not tried:
        raise invalid("These people can't be split into that many groups.")
    quality, k, labels = max(tried, key=lambda t: (t[0], -t[1]))
    # Group 1 has the highest values overall
    order = sorted(range(k), key=lambda g: -z[labels == g].mean())
    number = {g: i for i, g in enumerate(order)}
    share, _, scores = components(z)
    groups = []
    for g in order:
        mine = labels == g
        groups.append({"label": f"Group {number[g] + 1}", "n": int(mine.sum()),
                       "means": [_round(frame.numbers[c][mine].mean()) for c in keys],
                       "z": [_round(v) for v in z[mine].mean(0)],
                       "people": sorted(frame.rows[i]["name"] for i in np.flatnonzero(mine)),
                       "departments": Counter(frame.rows[i]["department"] for i in np.flatnonzero(mine)
                                              ).most_common(3)})
    strength = ("These people form clear groups" if quality >= 0.5 else "There's some grouping" if quality >= 0.25
                else "There are no clear groups: people are spread out, so these are only a rough split")
    if min(g["n"] for g in groups) < 3:
        frame.warnings.append("A group with one or two people is closer to a list of unusual people than a group.")
    return {"variables": [frame.labels[c] for c in keys], "k": k, "silhouette": _round(quality),
            "tried": [{"k": t[1], "silhouette": _round(t[0])} for t in tried], "groups": groups,
            "share": [_round(100 * v, 1) for v in share[:2]],
            "points": [{"name": r["name"], "group": f"Group {number[labels[i]] + 1}", "department": r["department"],
                        "x": _round(scores[i, 0]), "y": _round(scores[i, 1])} for i, r in enumerate(frame.rows)],
            "verdict": f"{strength} (silhouette {quality:.2f}; 1 is perfect). Shown as {k} groups"
                       f"{'' if wanted else ', the number that separates them best'}."}


# ---------- endpoint ----------

class MultiIn(SetIn):
    method: Method
    variables: list[Annotated[str, StringConstraints(min_length=1, max_length=160)]] = Field(min_length=1,
                                                                                            max_length=12)
    outcome: str | None = Field(None, max_length=160)
    clusters: int | None = Field(None, ge=2, le=6)
    impute: bool = False


def multivariate(data: Dataset, body: MultiIn) -> dict[str, Any]:
    chosen = list(dict.fromkeys(body.variables))
    explains = body.method in ("regression", "anova")
    kinds = {key: derive(data, key).kind for key in [*chosen, *([body.outcome] if explains and body.outcome else [])]}
    numbers = [k for k in chosen if kinds[k] == "number"]
    categories = [k for k in chosen if kinds[k] == "category"]
    if not explains:
        if categories:
            raise invalid("This method needs numbers only.")
        frame = Frame(data, numbers, [], body.impute)
        result = {"correlation": correlation_matrix, "pca": pca}[body.method](frame) if body.method != "clusters" \
            else clusters(frame, body.clusters)
    else:
        if not body.outcome or kinds[body.outcome] != "number" or body.outcome in chosen:
            raise invalid("Choose the number to explain, different from the others.")
        if body.method == "anova" and (len(categories) != 2 or numbers):
            raise invalid("Choose two different categories.")
        # What's explained is never filled in
        present = Dataset(**{**data.__dict__, "rows": [r for r in data.rows if r.get(body.outcome) is not None]})
        frame = Frame(present, [body.outcome, *numbers], categories, body.impute)
        frame.left_out += len(data.rows) - len(present.rows)
        if not frame.n:
            raise invalid("Nobody has all these values.")
        result = regression(frame, body.outcome, chosen) if body.method == "regression" \
            else two_way_anova(frame, body.outcome, *categories)
    return {"kind": f"multi-{body.method}", **result, **frame.base()}


@router.post("/multivariate")
def multivariate_endpoint(org_id: uuid.UUID, body: MultiIn, actor: Actor = Depends(get_actor),
                          db: Session = Depends(get_db)) -> dict[str, Any]:
    """Several variables at once, for the people this person may see"""
    role = allowed(db, actor, org_id)
    data = build_dataset(db, org_id, actor, role, body)
    result = multivariate(data, body)
    titles = {"correlation": "Correlation matrix", "regression": f"What explains {result.get('outcome')}",
              "anova": f"{result.get('outcome')} by two categories", "pca": "Main patterns (PCA)",
              "clusters": "Groups of similar people"}
    return {"x": body.method, "y": body.outcome, "x_label": titles[body.method], "y_label": None, **result}
