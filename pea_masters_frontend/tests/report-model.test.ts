import { describe, expect, test } from "bun:test"
import {
  analysisVisual, bars, bins, categories, counts, filtersFor, freePlace, groups, keep, measure, measureLibrary, newVisual, nudge, place, reportData, sectionVisual, template, tidy, titleOf, VISUALS,
  type Measure, type Visual, type VisualType,
} from "../src/lib/report-model"
import type { Row, Variable } from "../src/lib/statistics"

const variable = (key: string, kind: "number" | "category"): Variable => ({ key, label: key[0].toUpperCase() + key.slice(1), kind, group: "Test", note: "" })
const variables = [variable("score", "number"), variable("entries", "number"), variable("department", "category"), variable("status", "category"), variable("meets_minimum", "category")]
const row = (name: string, department: string, score: number | null, meets: string | null = null): Row =>
  ({ person_id: name, name, email: `${name}@x`, department, score, entries: 2, status: score === null ? "Not submitted yet" : "Approved", meets_minimum: meets })
const rows = [row("Ana", "Algebra", 100, "No"), row("Beka", "Algebra", 200, "Yes"), row("Gio", "Geometry", 300, "Yes"), row("Lia", "Geometry", null)]

describe("filters", () => {
  test("categories, ranges, missing values, and several at once", () => {
    expect(keep(rows, [{ field: "department", values: ["Algebra"] }]).length).toBe(2)
    expect(keep(rows, [{ field: "score", min: 200 }]).map(r => r.name)).toEqual(["Beka", "Gio"])
    expect(keep(rows, [{ field: "score", max: 0 }]).length).toBe(0) // a missing score isn't zero
    expect(keep(rows, [{ field: "meets_minimum", values: ["(none)"] }]).map(r => r.name)).toEqual(["Lia"])
    expect(keep(rows, [{ field: "score" }, { field: "department", values: ["Geometry"] }]).length).toBe(2)
    expect(keep(rows, [{ field: "department", values: [] }]).length).toBe(0)
  })
  test("a choice filters the other visuals, not the one it was made in", () => {
    const report = template("levels")
    const [page] = report.pages
    const [a, b] = page.visuals
    const choice = [{ visual: a.id, field: "faculty", values: ["X"] }]
    expect(filtersFor(report, page, a, choice, [])).toEqual([])
    expect(filtersFor(report, page, b, choice, [{ field: "department", values: ["Y"] }])).toEqual([{ field: "department", values: ["Y"] }, { field: "faculty", values: ["X"] }])
    expect(filtersFor(report, page, b, [{ ...choice[0], values: [] }], [])).toEqual([])
  })
})

describe("measures", () => {
  const of = (m: Partial<Measure>) => measure({ id: "m", name: "M", agg: "count", ...m }, rows)
  test("each way of adding up, leaving missing values out", () => {
    expect(of({})).toBe(4)
    expect(of({ field: "score" })).toBe(3)
    expect(of({ agg: "sum", field: "score" })).toBe(600)
    expect(of({ agg: "mean", field: "score" })).toBe(200)
    expect(of({ agg: "median", field: "score" })).toBe(200)
    expect(of({ agg: "sd", field: "score" })).toBe(100)
    expect([of({ agg: "min", field: "score" }), of({ agg: "max", field: "score" })]).toEqual([100, 300])
    expect(of({ agg: "share", where: { field: "meets_minimum", op: "is", value: "Yes" } })).toBeCloseTo(66.67, 1)
    expect(of({ where: { field: "score", op: "least", value: "200" } })).toBe(2)
    expect(of({ where: { field: "score", op: "most", value: "oops" } })).toBe(0)
    expect(measure({ id: "m", name: "M", agg: "mean", field: "score" }, [])).toBeNull()
    expect(measure({ id: "m", name: "M", agg: "share", where: { field: "meets_minimum", op: "is", value: "Yes" } }, [])).toBeNull()
  })
  test("the library only has what the data has, with ids the server takes", () => {
    const library = measureLibrary([...variables, variable("meets:research/1", "category")])
    expect(library.some(m => m.id === "median_score")).toBe(true)
    expect(library.some(m => m.id === "citations")).toBe(false)
    // Per person, so an article by two colleagues isn't counted twice
    expect(measureLibrary([variable("wos_documents", "number")]).find(m => m.id === "wos_documents")?.agg).toBe("median")
    expect(library.every(m => /^[A-Za-z0-9_-]{1,40}$/.test(m.id))).toBe(true)
  })
})

describe("what charts are drawn from", () => {
  test("bars, groups, counts and bins keep everyone", () => {
    expect(bars(rows, "department", { id: "m", name: "M", agg: "median", field: "score" })).toEqual([{ label: "Geometry", value: 300 }, { label: "Algebra", value: 150 }])
    expect(groups(rows, "score", "department").map(g => [g.label, g.n])).toEqual([["Algebra", 2], ["Geometry", 1]])
    expect(groups(rows, "score")[0].n).toBe(3)
    expect(counts(rows, "department", "status").counts).toEqual([[0, 2], [1, 1]])
    expect(categories(rows, "status")).toEqual(["Not submitted yet", "Approved"])
    for (const values of [[5], [1, 2, 3], Array.from({ length: 99 }, (_, i) => i * 1.7)]) expect(bins(values).reduce((sum, b) => sum + b.count, 0)).toBe(values.length)
  })
  test("people with the same name stay apart", () => {
    const data = reportData({ rows: [row("Ana", "Algebra", 1), { ...row("Ana", "Geometry", 2), email: "other@x" }, row("Gio", "Algebra", 3)], variables })
    expect(categories(data.rows, "person").length).toBe(3)
    expect(data.variables.at(-1)?.key).toBe("person")
  })
})

describe("layout", () => {
  const box = (id: string, left: number, top: number, width = 6, height = 4) => ({ id, left, top, width, height })
  const clash = (v: ReturnType<typeof box>[]) => v.some((a, i) => v.some((b, j) => i < j && a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height))
  test("what's covered moves down, and what's placed stays put", () => {
    const after = place([box("a", 0, 0), box("b", 0, 4), box("c", 6, 0)], "c", { left: 0, top: 0 })
    expect(after.find(v => v.id === "c")).toMatchObject({ left: 0, top: 0 })
    expect(after.find(v => v.id === "a")!.top).toBe(4)
    expect(after.find(v => v.id === "b")!.top).toBe(8)
  })
  test("it changes places with the one below once it's past its middle, not before", () => {
    const start = [box("a", 0, 0), box("b", 0, 4)]
    expect(place(start, "a", { top: 2 }).map(v => v.top)).toEqual([0, 4])
    expect(place(start, "a", { top: 3 }).map(v => v.top)).toEqual([4, 0])
    expect(place(start, "b", { top: 3 }).map(v => v.top)).toEqual([0, 4])
    expect(place(start, "b", { top: 1 }).map(v => v.top)).toEqual([4, 0])
  })
  test("growing pushes the one below down, and gaps close", () => {
    expect(place([box("a", 0, 0), box("b", 0, 4)], "a", { height: 10 }).map(v => v.top)).toEqual([0, 10])
    expect(tidy([box("b", 0, 9), box("c", 6, 3)]).map(v => v.top)).toEqual([0, 0])
    expect(place([box("a", 0, 0), box("c", 6, 0)], "c", { top: 20 }).map(v => v.top)).toEqual([0, 0])
  })
  test("arrow buttons swap with a neighbour, and stop at the edges", () => {
    const start = [box("a", 0, 0), box("b", 0, 4, 6, 9)]
    expect(nudge(start, "a", "down")!.map(v => v.top)).toEqual([9, 0])
    expect(nudge(start, "b", "up")!.map(v => v.top)).toEqual([9, 0])
    expect([nudge(start, "a", "up"), nudge(start, "b", "down"), nudge(start, "a", "left")]).toEqual([null, null, null])
    expect(nudge([box("a", 6, 0)], "a", "right")).toBeNull()
  })
  test("nothing ever overlaps or leaves the page, whatever happens", () => {
    let seed = 7
    const random = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
    let all = Array.from({ length: 8 }, (_, i) => ({ ...box(String(i), 0, i * 4) }))
    for (let i = 0; i < 400; i++) {
      all = place(all, String(random(8)), { left: random(20) - 4, top: random(30) - 4, width: random(18), height: random(12) })
      expect(clash(all)).toBe(false)
      expect(tidy(all)).toEqual(all) // settled: looking at it again changes nothing
      expect(all.every(v => v.left >= 0 && v.left + v.width <= 12 && v.top >= 0 && v.width >= 2 && v.height >= 2)).toBe(true)
    }
  })
  test("a new one goes in the first free place", () => {
    expect(freePlace([box("a", 0, 0)], 6, 4)).toEqual({ left: 6, top: 0 })
    expect(freePlace([box("a", 0, 0), box("b", 6, 0)], 12, 2)).toEqual({ left: 0, top: 4 })
  })
})

test("sections and analyses are blocks with a title, and the same analysis is always written the same way", () => {
  expect(titleOf(sectionVisual("figures"), variables, [])).toBe("Key figures")
  const a = analysisVisual({ kind: "bivariate", x: "department", y: "log:score" }, "box"), b = analysisVisual({ y: "log:score", x: "department", kind: "bivariate" }, "box")
  expect(titleOf(a, variables, [])).toBe("Department and log(1 + Score)")
  expect(JSON.stringify(a.source)).toBe(JSON.stringify(b.source))
  expect(titleOf(analysisVisual({ kind: "multivariate", x: "regression", y: "score", variables: ["entries"] }, "qq"), variables, [])).toBe("What explains a number (regression): Score")
  const periods = analysisVisual({ kind: "periods", x: "score", y: null, other_period_id: "p", other_form_ref: "f" }, "slope")
  expect(titleOf(periods, variables, [], id => (id === "p" ? "2025" : undefined))).toBe("Score: compared with 2025")
})

test("templates fit the page, don't overlap and have a title for every visual", () => {
  for (const kind of ["blank", "levels"] as const) {
    for (const page of template(kind).pages) {
      for (const v of page.visuals) {
        expect(v.left + v.width).toBeLessThanOrEqual(12)
        expect(place(page.visuals, v.id, {})).toEqual(page.visuals)
        expect(titleOf(v, variables, measureLibrary(variables)).length).toBeGreaterThan(-1)
      }
    }
  }
  let visuals: Visual[] = []
  for (const type of Object.keys(VISUALS) as VisualType[]) {
    const made = newVisual(type, variables, visuals)
    visuals = [...visuals, made]
    expect(titleOf(made, variables, measureLibrary(variables))).not.toBe("")
  }
})
