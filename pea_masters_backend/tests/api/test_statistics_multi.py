"""Several variables at once (app/statistics_multi.py), transformed variables and the data checks (app/statistics.py),
checked against answers known from how the data was made, or worked out another way."""

import numpy as np
import pytest
from fastapi import HTTPException
from scipy import stats as sps

from app.statistics import Dataset, Variable, derive, describe, duplicates_of, missing_by_department
from app.statistics_multi import MultiIn, multivariate
from tests.api.test_evaluation_reviews import submitted_form
from tests.api.test_sent_evaluations import team  # noqa: F401 (a fixture)

NO_ID = "00000000-0000-4000-8000-000000000000"
NOISE = sps.norm.ppf((np.arange(1, 41) - 0.5) / 40)


def data_of(**columns):
    """A dataset with these columns: text makes a category, anything else a number"""
    n = len(next(iter(columns.values())))
    variables = [Variable(key=k, label=k.title(), kind="category" if isinstance(v[0], str) else "number", group="Test")
                 for k, v in columns.items()]
    rows = [{"person_id": str(i), "name": f"Person {i}", "email": f"{i}@iliauni.edu.ge", "department": "D",
             "faculty": "F", "score": 1.0,
             **{k: (float(v[i]) if isinstance(v[i], (float, np.floating, int, np.integer)) else v[i])
                for k, v in columns.items()}} for i in range(n)]
    return Dataset(period=None, form_name=None, total_minimum=None, parts=[], items={}, variables=variables, rows=rows,
                   entries=[])


def run(data, method, variables, **extra):
    return multivariate(data, MultiIn(period_id=NO_ID, form_ref="f", method=method, variables=variables, **extra))


def shuffled(seed):
    return np.random.default_rng(seed).permutation(NOISE)


# ---------- the methods ----------

def test_the_correlation_matrix_finds_the_related_pair_and_corrects_for_luck():
    a = shuffled(1)
    result = run(data_of(a=a, b=2 * a + 1, c=shuffled(2)), "correlation", ["a", "b", "c"])
    assert result["matrix"][0][1] == 1 and result["matrix"][0][0] == 1
    assert (result["pairs"][0]["a"], result["pairs"][0]["b"]) == ("A", "B")
    assert result["matrix"][0][2] == pytest.approx(sps.spearmanr(a, shuffled(2)).statistic, abs=1e-3)
    assert any("say almost the same thing" in w for w in result["warnings"])
    assert result["verdict"].startswith("1 of 3 pairs")


def test_regression_recovers_the_numbers_the_data_was_made_with():
    a, b = shuffled(3), shuffled(4)
    y = 10 + 3 * a - 2 * b + 0.3 * shuffled(5)
    result = run(data_of(y=y, a=a, b=b), "regression", ["a", "b"], outcome="y")
    by = {c["key"]: c for c in result["coefficients"]}
    assert by["a"]["b"] == pytest.approx(3, abs=0.2) and by["b"]["b"] == pytest.approx(-2, abs=0.2)
    assert by["a"]["low"] < by["a"]["b"] < by["a"]["high"] and by["a"]["p"] < 0.001
    assert result["r2"] > 0.95 and result["r2_predicted"] < result["r2"]
    # One predictor: the same as scipy's line
    one, line = run(data_of(y=y, a=a), "regression", ["a"], outcome="y"), sps.linregress(a, y)
    assert one["coefficients"][0]["se"] == pytest.approx(line.stderr, abs=1e-3)
    assert one["p"] == pytest.approx(line.pvalue, abs=1e-4) and one["r2"] == pytest.approx(line.rvalue ** 2, abs=1e-3)


def test_leaving_each_person_out_matches_doing_it_the_long_way():
    a = shuffled(6)
    y = a + shuffled(7)
    result = run(data_of(y=y, a=a), "regression", ["a"], outcome="y")
    errors = []
    for i in range(40):
        mask = np.arange(40) != i
        line = sps.linregress(a[mask], y[mask])
        errors.append(y[i] - (line.intercept + line.slope * a[i]))
    assert result["r2_predicted"] == pytest.approx(1 - sum(e * e for e in errors) / ((y - y.mean()) ** 2).sum(),
                                                   abs=1e-3)


def test_regression_with_a_category_compares_with_the_biggest_group():
    group = ["big"] * 24 + ["small"] * 16
    y = np.array([10.0] * 24 + [15.0] * 16) + 0.1 * shuffled(8)
    result = run(data_of(y=y, group=group), "regression", ["group"], outcome="y")
    [c] = result["coefficients"]
    assert c["label"] == "Group: small" and c["b"] == pytest.approx(5, abs=0.2)
    assert result["references"] == ["Group: compared with big"]


def test_a_value_made_from_the_others_and_repeats_are_pointed_out():
    a, b = shuffled(9), shuffled(10)
    result = run(data_of(y=a + b, a=a, b=b, again=3 * a), "regression", ["a", "b", "again"], outcome="y")
    assert any("gives the value exactly" in w or "give the value exactly" in w for w in result["warnings"])
    assert any(w.startswith("Again repeats") for w in result["warnings"])


def test_one_person_who_changes_the_result_is_named():
    a = np.append(NOISE[:39], 8)
    y = np.append(0.05 * shuffled(11)[:39], 60)
    result = run(data_of(y=y, a=a), "regression", ["a"], outcome="y")
    assert result["influential"][0]["name"] == "Person 39"
    assert result["influential"][0]["r2_without"] < result["r2"]


def test_two_way_anova_in_a_balanced_design_matches_the_textbook():
    a = [x for x in ("p", "q") for _ in range(20)]
    b = [x for _ in range(2) for x in ("s", "t") for _ in range(10)]
    y = np.array([(5 if x == "q" else 0) + (3 if z == "t" else 0) for x, z in zip(a, b, strict=True)], float)
    y += shuffled(12)
    result = run(data_of(y=y, a=a, b=b), "anova", ["a", "b"], outcome="y")
    first, second, together, rest = result["effects"]
    grand = y.mean()
    ss = sum(20 * (y[[i for i in range(40) if a[i] == g]].mean() - grand) ** 2 for g in "pq")
    assert first["ss"] == pytest.approx(ss, abs=1e-2) and first["df"] == 1
    assert first["p"] < 0.001 and second["p"] < 0.001 and together["p"] > 0.05
    assert first["ss"] + second["ss"] + together["ss"] + rest["ss"] == pytest.approx(((y - grand) ** 2).sum(), abs=0.1)
    assert len(result["cells"]) == 4 and all(c["n"] == 10 for c in result["cells"])


def test_two_way_anova_sees_when_one_depends_on_the_other():
    a = [x for x in ("p", "q") for _ in range(20)]
    b = [x for _ in range(2) for x in ("s", "t") for _ in range(10)]
    y = np.array([4.0 if (x == "q") == (z == "t") else 0.0 for x, z in zip(a, b, strict=True)]) + shuffled(13)
    result = run(data_of(y=y, a=a, b=b), "anova", ["a", "b"], outcome="y")
    assert "depends on the other (p < 0.001)" in result["verdict"]
    # The same split twice can't be told apart
    same = run(data_of(y=y, a=a, b=["P" if x == "p" else "Q" for x in a]), "anova", ["a", "b"], outcome="y")
    assert "can't be told apart" in same["verdict"]


def test_pca_puts_three_versions_of_one_thing_in_one_pattern():
    a = shuffled(14)
    data = data_of(a=a, b=a + 0.05 * shuffled(15), c=-a + 0.05 * shuffled(16), d=shuffled(17))
    result = run(data, "pca", ["a", "b", "c", "d"])
    assert 70 < result["share"][0] < 80 and sum(result["share"]) == pytest.approx(100, abs=0.5)
    first = [row[0] for row in result["loadings"]]
    assert abs(first[0]) > 0.95 and first[0] * first[2] < 0  # c goes the other way
    assert "(the other way)" in result["verdict"]
    assert run(data_of(a=a, b=a, c=a), "pca", ["a", "b", "c"])["share"] == [100.0]  # only one pattern exists


def test_clusters_find_three_groups_that_are_there_and_say_when_there_are_none():
    centre = np.repeat([0.0, 20, 40], [14, 13, 13])
    data = data_of(a=centre + shuffled(18), b=centre + shuffled(19))
    result = run(data, "clusters", ["a", "b"])
    assert result["k"] == 3 and [g["n"] for g in result["groups"]] == [13, 13, 14]  # the highest first
    assert result["verdict"].startswith("These people form clear groups")
    assert result == run(data_of(a=centre + shuffled(18), b=centre + shuffled(19)), "clusters", ["a", "b"])
    assert run(data, "clusters", ["a", "b"], clusters=2)["k"] == 2
    blob = run(data_of(**{k: shuffled(20 + i) for i, k in enumerate("abcdef")}), "clusters", list("abcdef"))
    assert "no clear groups" in blob["verdict"]


def test_missing_values_are_left_out_or_filled_and_both_are_said():
    a, b = list(shuffled(30)), list(shuffled(31))
    b[0] = None
    data = data_of(a=a, b=b, c=list(shuffled(32)))
    plain = run(data, "correlation", ["a", "b", "c"])
    filled = run(data, "correlation", ["a", "b", "c"], impute=True)
    assert (plain["n"], plain["left_out"], plain["filled"]) == (39, 1, 0)
    assert (filled["n"], filled["left_out"], filled["filled"]) == (40, 0, 1)


@pytest.mark.parametrize(("method", "variables", "extra"), [
    ("pca", ["a", "b"], {}), ("correlation", ["a", "same"], {}), ("pca", ["a", "b", "group"], {}),
    ("regression", ["a"], {}), ("regression", ["a"], {"outcome": "a"}), ("regression", ["a"], {"outcome": "group"}),
    ("regression", ["a"], {"outcome": "same"}), ("regression", ["same"], {"outcome": "a"}),
    ("anova", ["group"], {"outcome": "a"}), ("anova", ["group", "one"], {"outcome": "a"}),
    ("clusters", ["nothing"], {}), ("correlation", ["part:made-up", "a"], {})])
def test_what_cannot_be_worked_out_is_refused_with_a_reason(method, variables, extra):
    data = data_of(a=shuffled(33), b=shuffled(34), same=[5.0] * 40, group=["x", "y"] * 20, one=["only"] * 40)
    with pytest.raises(HTTPException) as refused:
        run(data, method, variables, **extra)
    assert refused.value.status_code == 422 and refused.value.detail["message"]


@pytest.mark.parametrize("n", [0, 1, 2, 3, 5, 8])
@pytest.mark.parametrize("method", ["correlation", "regression", "anova", "pca", "clusters"])
def test_few_people_give_a_result_or_a_reason_never_a_crash(n, method):
    data = data_of(a=shuffled(35)[:n].round(1), b=np.arange(40.0)[:n] % 2, c=shuffled(36)[:n],
                   g=(["x", "y"] * 4)[:n] or [], h=(["s", "s", "t"] * 3)[:n]) if n else data_of(
        a=[1.0], b=[1.0], c=[1.0], g=["x"], h=["s"])
    if not n:
        data.rows.clear()
    variables = ["g", "h"] if method == "anova" else ["a", "b", "c"] if method != "regression" else ["b", "g"]
    try:
        result = run(data, method, variables, outcome="c")
        assert result["verdict"] and "nan" not in repr(result)
    except HTTPException as refused:
        assert refused.status_code == 422


# ---------- transformed variables ----------

def test_transformed_variables():
    data = data_of(cites=[0, 1, 9, 99], group=["x", "x", "y", "y"], half=["s", "t", "s", "t"])
    assert derive(data, "log:cites").label == "log(1 + Cites)"
    assert [round(r["log:cites"], 3) for r in data.rows] == [0, 0.693, 2.303, 4.605]
    derive(data, "z:cites")
    assert sum(r["z:cites"] for r in data.rows) == pytest.approx(0)
    assert derive(data, "band:cites").kind == "category"
    assert [r["band:cites"][:2] for r in data.rows] == ["1.", "2.", "3.", "4."]
    derive(data, "cross:group|half")
    assert data.rows[0]["cross:group|half"] == "x · s"
    negative = data_of(early=[-3, 2])
    for dataset, key in [(negative, "log:early"), (data, "log:group"), (data, "cross:group"),
                         (data, "cross:group|group"), (data, "cross:group|cites"), (data, "sqrt:cites")]:
        with pytest.raises(HTTPException) as refused:
            derive(dataset, key)
        assert refused.value.status_code == 422, key


# ---------- the data checks ----------

def test_leave_one_out_flags_the_value_the_others_make_a_surprise():
    rows = [{"name": f"P{i}", "v": v} for i, v in enumerate([10, 11, 12, 10, 11, 12, 11, 30])]
    assert {o["name"] for o in describe(rows, "v")["outliers"] if o["rule"] == "leave-one-out"} == {"P7"}
    same = [{"name": "P", "v": 5}] * 8
    assert describe(same, "v")["outliers"] == []


def test_uneven_missing_values_and_duplicates_are_found():
    data = data_of(a=[None if i < 9 else 1.0 for i in range(40)])
    for i, row in enumerate(data.rows):
        row["department"] = "X" if i < 12 else "Y"
    data.variables[0].kind = "number"
    [found] = missing_by_department(data)
    assert found["uneven"] and [(c["department"], c["missing"]) for c in found["cells"]] == [("X", 9), ("Y", 0)]

    data.rows[1]["name"] = "person  0"  # the same name, another account
    data.entries = [{"person_id": "0", "name": "Person 0", "doi": "10.1/a"}, {"person_id": "0", "name": "Person 0",
                    "doi": "10.1/a"}, {"person_id": "5", "name": "Person 5", "doi": "10.1/a"},  # a co-author: fine
                    {"person_id": "5", "name": "Person 5", "doi": None}]
    found = duplicates_of(data)
    assert found["dois"] == [{"name": "Person 0", "doi": "10.1/a", "times": 2}]
    assert len(found["names"]) == 2


# ---------- through the API ----------

def test_through_the_api_with_the_same_access(as_admin, base, team):  # noqa: F811
    evaluation_id, _ = submitted_form(as_admin, base, team)
    period_id = team["head"].get(f"{base}/evaluations/{evaluation_id}").json()["period"]["id"]
    body = {"period_id": period_id, "form_ref": "isu-self-assessment", "method": "correlation",
            "variables": ["score", "entries"]}
    few = team["head"].post(f"{base}/statistics/multivariate", json=body)
    assert few.status_code == 422 and few.json()["detail"]["code"] == "choose_variables"  # one person
    assert team["nino"].post(f"{base}/statistics/multivariate", json=body).status_code == 403
    for bad in [{"variables": []}, {"variables": ["x"] * 13}, {"method": "magic"}, {"clusters": 99}]:
        assert as_admin.post(f"{base}/statistics/multivariate", json={**body, **bad}).status_code == 422

    logged = team["head"].post(f"{base}/statistics/analyze", json={
        "period_id": period_id, "form_ref": "isu-self-assessment", "kind": "univariate", "x": "log:entries"}).json()
    assert logged["x_label"] == "log(1 + Entries sent)"
    data = team["head"].post(f"{base}/statistics/dataset", json={
        "period_id": period_id, "form_ref": "isu-self-assessment"}).json()
    assert data["overview"]["duplicates"] == {"dois": [], "names": []}
    assert next(v for v in data["variables"] if v["key"] == "citations")["source"].startswith("Web of Science")

    item = {"type": "analysis", "kind": "multivariate", "x": "regression", "y": "score", "variables": ["entries"],
            "plot": "coefficients"}
    board = {"name": "Several", "definition": {"items": [item]}}
    assert as_admin.post(f"{base}/statistics/boards", json=board).status_code == 201
    board["definition"]["items"] = [{**item, "variables": []}]
    assert as_admin.post(f"{base}/statistics/boards", json=board).status_code == 422
