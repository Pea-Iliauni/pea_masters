/**
 * Statistics reports (Administration → Statistics → Report): what a report is made of, and how its filters, measures
 * and layout work. The rows come from the server, which sends only the people the viewer may see; everything here
 * happens on those rows in the browser, so clicking a bar changes the page at once.
 */
import { msg } from "./i18n/msg"
import { groupOf, type Counts, type Group } from "./plots"
import { METHODS, variableLabel } from "./several"
import type { AnalysisSource, Bin, DatasetOut, Include, Level, Row, Variable } from "./statistics"
import { SECTION_TITLES } from "./statistics-report"

/** Colours that stay apart for colour-blind people, in the order of --series-1 to --series-8 (Charts.css) */
export const COLOURS = [msg("blue"), msg("orange"), msg("aqua"), msg("yellow"), msg("magenta"), msg("green"), msg("violet"), msg("red")] as const
export type Colour = (typeof COLOURS)[number]
export type Filter = { field: string; values?: string[] | null; min?: number | null; max?: number | null }
export type Condition = { field: string; op: "is" | "not" | "least" | "most"; value: string }
export type Agg = "count" | "sum" | "mean" | "median" | "min" | "max" | "sd" | "share"
export type Measure = { id: string; name: string; agg: Agg; field?: string | null; where?: Condition | null }
export type VisualType =
  | "card" | "bar" | "stacked" | "histogram" | "box" | "violin" | "strip" | "scatter" | "heatmap" | "table" | "slicer" | "text" | "test" | "section" | "analysis"
export type Visual = {
  id: string; type: VisualType; title: string; x?: string | null; y?: string | null; measures: string[]
  mode: "grouped" | "stacked" | "shares"; minimum: boolean; text: string; note: string
  section?: string | null; source?: AnalysisSource | null; plot?: string | null; colour?: Colour | null
  left: number; top: number; width: number; height: number; filters: Filter[]
}
export type Drill = "faculty" | "department" | "person"
export type Page = { id: string; name: string; drill?: Drill | null; visuals: Visual[]; filters: Filter[] }
export type Choice = { visual: string; field: string; values: string[] }
export type Bookmark = { id: string; name: string; page: string; choices: Choice[]; carried: Filter[] }
export type Definition = {
  period_id: string | null; form_ref: string | null; include: Include; level: Level; unit_id: string | null; person_id: string | null
  language: "en" | "ka"; colour: Colour | null
  pages: Page[]; filters: Filter[]; measures: Measure[]; bookmarks: Bookmark[]
}

export const COLUMNS = 12
export const ROW = 44 // pixels
export const newId = () => crypto.randomUUID().slice(0, 18)

/* ---------- the data ---------- */

/** Adds "Person" as something to group and filter by; people with the same name stay apart */
export function reportData(data: Pick<DatasetOut, "rows" | "variables">): { rows: Row[]; variables: Variable[] } {
  const times = new Map<string, number>()
  for (const r of data.rows) times.set(r.name, (times.get(r.name) ?? 0) + 1)
  return {
    rows: data.rows.map(r => ({ ...r, person: (times.get(r.name) ?? 0) > 1 ? `${r.name} (${r.email})` : r.name })),
    variables: [...data.variables, { key: "person", label: "Person", kind: "category", group: "Person", note: "" }],
  }
}

/** How a category is written, also when it's missing */
export const text = (value: unknown) => (value === null || value === undefined || value === "" ? "(none)" : String(value))

export function passes(row: Row, filter: Filter): boolean {
  const value = row[filter.field]
  if (filter.values) return filter.values.includes(text(value))
  if (filter.min === null || filter.min === undefined) {
    if (filter.max === null || filter.max === undefined) return true
  }
  if (typeof value !== "number") return false
  return value >= (filter.min ?? -Infinity) && value <= (filter.max ?? Infinity)
}

export const keep = (rows: Row[], filters: Filter[]) => rows.filter(row => filters.every(f => passes(row, f)))

const STATUS = ["Not submitted yet", "Waiting for review", "Being updated", "Returned", "Approved"]

/** The different values of a category, in a sensible order */
export function categories(rows: Row[], field: string): string[] {
  const found = [...new Set(rows.map(r => text(r[field])))]
  return field === "status" ? found.sort((a, b) => STATUS.indexOf(a) - STATUS.indexOf(b)) : found.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

/**
 * The filters a visual shows its figures with: the report's, the page's, its own, the ones carried from another page,
 * every slicer, and what's been chosen in the page's other visuals (its own choice would hide what can be chosen).
 */
export function filtersFor(definition: Definition, page: Page, visual: Visual, choices: Choice[], carried: Filter[]): Filter[] {
  return [...definition.filters, ...page.filters, ...visual.filters, ...carried,
    ...choices.filter(c => c.visual !== visual.id && c.values.length > 0).map(c => ({ field: c.field, values: c.values }))]
}

/* ---------- measures ---------- */

export function measureLibrary(variables: Variable[]): Measure[] {
  const has = (key: string) => variables.some(v => v.key === key)
  const all: Measure[] = [
    { id: "people", name: "People", agg: "count" },
    { id: "submitted", name: "Submitted forms", agg: "count", field: "score" },
    { id: "approved_people", name: "Approved forms", agg: "count", where: { field: "status", op: "is", value: "Approved" } },
    { id: "median_score", name: "Median score", agg: "median", field: "score" },
    { id: "mean_score", name: "Average score", agg: "mean", field: "score" },
    { id: "meets", name: "Meet the total minimum (%)", agg: "share", where: { field: "meets_minimum", op: "is", value: "Yes" } },
    { id: "median_claimed", name: "Median points claimed", agg: "median", field: "claimed" },
    { id: "entries", name: "Entries sent", agg: "sum", field: "entries" },
    { id: "rejection", name: "Average rejection rate (%)", agg: "mean", field: "rejection_rate" },
    { id: "wos", name: "Entries in Web of Science", agg: "sum", field: "wos_indexed" },
    { id: "citations", name: "Citations", agg: "sum", field: "citations" },
    { id: "outputs", name: "Research outputs", agg: "sum", field: "outputs" },
    // Per person: added up, an article by two colleagues would count twice
    { id: "wos_documents", name: "Median Web of Science documents", agg: "median", field: "wos_documents" },
    { id: "wos_citations", name: "Median Web of Science citations", agg: "median", field: "wos_citations" },
    { id: "wos_h_index", name: "Median Web of Science h-index", agg: "median", field: "wos_h_index" },
    ...variables.filter(v => v.key.startsWith("meets:")).map((v): Measure => ({
      id: `part_${v.key.slice(6).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 34)}`, name: `${v.label} (%)`, agg: "share", where: { field: v.key, op: "is", value: "Yes" },
    })),
  ]
  return all.filter(m => (!m.field || has(m.field)) && (!m.where || has(m.where.field)))
}

function holds(row: Row, c: Condition): boolean {
  const value = row[c.field]
  if (c.op === "is") return text(value) === c.value
  if (c.op === "not") return text(value) !== c.value
  if (typeof value !== "number" || c.value.trim() === "" || Number.isNaN(Number(c.value))) return false
  return c.op === "least" ? value >= Number(c.value) : value <= Number(c.value)
}

/** A measure over these people; null when nobody has the value */
export function measure(m: Measure, rows: Row[]): number | null {
  const { where } = m
  if (m.agg === "share") {
    const known = where ? rows.filter(r => r[where.field] !== null && r[where.field] !== undefined) : []
    return known.length ? (100 * known.filter(r => holds(r, where!)).length) / known.length : null
  }
  const chosen = where ? rows.filter(r => holds(r, where)) : rows
  if (m.agg === "count") return m.field ? chosen.filter(r => r[m.field!] !== null && r[m.field!] !== undefined).length : chosen.length
  const values = chosen.map(r => r[m.field ?? ""]).filter(v => typeof v === "number")
  if (!values.length) return null
  if (m.agg === "sum") return values.reduce((a, b) => a + b, 0)
  if (m.agg === "min") return Math.min(...values)
  if (m.agg === "max") return Math.max(...values)
  if (m.agg === "median") return groupOf("", values).median
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  if (m.agg === "mean") return mean
  return values.length > 1 ? Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1)) : null
}

/* ---------- what charts are drawn from ---------- */

export const numbersOf = (rows: Row[], field: string) => rows.map(r => r[field]).filter(v => typeof v === "number")

export function bars(rows: Row[], field: string, m: Measure): { label: string; value: number | null }[] {
  const out = categories(rows, field).map(label => ({ label, value: measure(m, rows.filter(r => text(r[field]) === label)) }))
  return field === "status" ? out : out.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))
}

export function groups(rows: Row[], number: string, field?: string | null): Group[] {
  const labels = field ? categories(rows, field) : ["Everyone"]
  return labels.flatMap(label => {
    const values = numbersOf(field ? rows.filter(r => text(r[field]) === label) : rows, number)
    return values.length ? [groupOf(label, values)] : []
  })
}

export function counts(rows: Row[], x: string, y: string): Counts {
  const down = categories(rows, x), across = categories(rows, y)
  return { rows: down, columns: across, counts: down.map(a => across.map(b => rows.filter(r => text(r[x]) === a && text(r[y]) === b).length)) }
}

export function bins(values: number[]): Bin[] {
  const lo = Math.min(...values), hi = Math.max(...values)
  if (lo === hi) return [{ from: lo - 0.5, to: hi + 0.5, count: values.length }]
  const n = Math.min(30, Math.max(5, Math.ceil(Math.log2(values.length) + 1)))
  const size = (hi - lo) / n
  return Array.from({ length: n }, (_, i) => ({
    from: lo + i * size, to: lo + (i + 1) * size,
    count: values.filter(v => Math.min(n - 1, Math.floor((v - lo) / size)) === i).length,
  }))
}

/* ---------- layout: a grid of 12 columns ---------- */

type Place = { id: string; left: number; top: number; width: number; height: number }
const overlap = (a: Place, b: Place) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

const sameColumns = (a: Place, b: Place) => a.left < b.left + b.width && b.left < a.left + a.width

/** Every visual as high as it goes under the ones before it, so there are no gaps */
function settle<T extends Place>(sequence: T[]): Map<string, T> {
  const out = new Map<string, T>()
  for (const v of sequence) {
    const top = Math.max(0, ...[...out.values()].filter(o => sameColumns(o, v)).map(o => o.top + o.height))
    out.set(v.id, top === v.top ? v : { ...v, top })
  }
  return out
}

const byPlace = (a: Place, b: Place) => a.top - b.top || a.left - b.left

/** The visuals without gaps between them (after one is removed) */
export function tidy<T extends Place>(visuals: T[]): T[] {
  const settled = settle([...visuals].sort(byPlace))
  return visuals.map(v => settled.get(v.id)!)
}

/**
 * Puts a visual somewhere, inside the page. It changes places with another once it's moved past the other's middle;
 * the others make room, and close the gap it left.
 */
export function place<T extends Place>(visuals: T[], id: string, change: Partial<Omit<Place, "id">>): T[] {
  const from = visuals.find(v => v.id === id)
  if (!from) return visuals
  const width = Math.min(COLUMNS, Math.max(2, change.width ?? from.width))
  const to = {
    ...from, width, height: Math.min(30, Math.max(2, change.height ?? from.height)),
    left: Math.min(COLUMNS - width, Math.max(0, change.left ?? from.left)), top: Math.min(400, Math.max(0, change.top ?? from.top)),
  }
  const before = (other: Place) => {
    if (to.top === from.top) return from.top <= other.top // resized, or moved sideways
    const middle = other.top + other.height / 2
    // One that was below it stays below until it's passed
    return sameColumns(from, other) && other.top > from.top ? to.top + to.height <= middle : to.top < middle
  }
  const others = visuals.filter(v => v.id !== id).sort(byPlace)
  const at = others.findIndex(other => sameColumns(to, other) && before(other))
  const settled = settle([...others.slice(0, at === -1 ? others.length : at), to, ...(at === -1 ? [] : others.slice(at))])
  return visuals.map(v => settled.get(v.id)!)
}

/** One step with the arrow buttons: a column sideways, or past the neighbour above or below (null: there's none) */
export function nudge<T extends Place>(visuals: T[], id: string, way: "left" | "right" | "up" | "down"): T[] | null {
  const v = visuals.find(o => o.id === id)
  if (!v) return null
  if (way === "left") return v.left > 0 ? place(visuals, id, { left: v.left - 1 }) : null
  if (way === "right") return v.left + v.width < COLUMNS ? place(visuals, id, { left: v.left + 1 }) : null
  const near = visuals.filter(o => o.id !== id && sameColumns(o, v) && (way === "up" ? o.top < v.top : o.top > v.top)).sort(byPlace)
  if (!near.length) return null
  if (way === "up") return place(visuals, id, { top: near[near.length - 1].top })
  return place(visuals, id, { top: near[0].top + near[0].height })
}

/** The first free place for a new visual, reading left to right and down */
export function freePlace(visuals: Place[], width: number, height: number): { left: number; top: number } {
  for (let top = 0; ; top++) {
    for (let left = 0; left + width <= COLUMNS; left++) {
      if (!visuals.some(v => overlap(v, { id: "", left, top, width, height }))) return { left, top }
    }
  }
}

/** Reading order: on a phone, on paper and for screen readers */
export const inOrder = (visuals: Visual[]) => [...visuals].sort((a, b) => a.top - b.top || a.left - b.left)

/* ---------- the kinds of visuals, and starting points ---------- */

export type Wells = { x?: "category" | "number" | "any"; xOptional?: boolean; y?: "category" | "number" | "any"; measures?: "one" | "many" }
export const VISUALS: Record<VisualType, { label: string; wells: Wells; size: [number, number]; xLabel?: string; yLabel?: string }> = {
  card: { label: msg("Card"), wells: { measures: "one" }, size: [3, 3] },
  bar: { label: msg("Bars"), wells: { x: "category", measures: "one" }, size: [6, 7], xLabel: msg("Groups") },
  stacked: { label: msg("Stacked bars"), wells: { x: "category", y: "category" }, size: [6, 8], xLabel: msg("Groups"), yLabel: msg("Colours") },
  histogram: { label: msg("Histogram"), wells: { y: "number" }, size: [6, 8], yLabel: msg("Number") },
  box: { label: msg("Box plot"), wells: { x: "category", xOptional: true, y: "number" }, size: [6, 7], xLabel: msg("Groups"), yLabel: msg("Number") },
  violin: { label: msg("Violin plot"), wells: { x: "category", xOptional: true, y: "number" }, size: [6, 8], xLabel: msg("Groups"), yLabel: msg("Number") },
  strip: { label: msg("Dots"), wells: { x: "category", xOptional: true, y: "number" }, size: [6, 7], xLabel: msg("Groups"), yLabel: msg("Number") },
  scatter: { label: msg("Scatter plot"), wells: { x: "number", y: "number" }, size: [6, 9], xLabel: msg("Across"), yLabel: msg("Up") },
  heatmap: { label: msg("Heat map"), wells: { x: "category", y: "category" }, size: [6, 7], xLabel: msg("Rows"), yLabel: msg("Columns") },
  table: { label: msg("Table"), wells: { x: "category", measures: "many" }, size: [6, 8], xLabel: msg("Rows") },
  slicer: { label: msg("Slicer"), wells: { x: "category" }, size: [3, 5], xLabel: msg("Choose by") },
  text: { label: msg("Text"), wells: {}, size: [12, 2] },
  section: { label: msg("Overview section"), wells: {}, size: [12, 10] },
  analysis: { label: msg("Analysis"), wells: {}, size: [12, 14] },
  test: { label: msg("Statistical test"), wells: { x: "any", y: "any" }, size: [6, 6], xLabel: msg("First variable"), yLabel: msg("Second variable") },
}

export function newVisual(type: VisualType, variables: Variable[], others: Visual[]): Visual {
  const { wells, size: [width, height] } = VISUALS[type]
  const category = variables.some(v => v.key === "department") ? "department" : variables.find(v => v.kind === "category")?.key
  const second = variables.some(v => v.key === "status") ? "status" : category
  const numeric = variables.filter(v => v.kind === "number").map(v => v.key)
  return {
    id: newId(), type, title: "", text: "", note: "", mode: "stacked", minimum: false, width, height, filters: [],
    x: wells.x === "number" ? (numeric.includes("entries") ? "entries" : numeric[0]) : wells.x ? category : null,
    y: wells.y === "category" ? second : wells.y ? (numeric.includes("score") ? "score" : numeric[0]) : null,
    measures: wells.measures === "many" ? ["people", "median_score"] : wells.measures ? ["median_score"] : [],
    ...freePlace(others, width, height),
  }
}

/** What a visual is called when it has no title of its own */
export function titleOf(v: Visual, variables: Variable[], measures: Measure[], periodName: (id: string) => string | undefined = () => undefined): string {
  if (v.title) return v.title
  const label = (key?: string | null) => variables.find(x => x.key === key)?.label ?? key ?? ""
  const names = v.measures.map(id => measures.find(m => m.id === id)?.name ?? "").filter(Boolean).join(", ")
  switch (v.type) {
    case "card": return names
    case "bar": return `${names} by ${label(v.x).toLowerCase()}`
    case "table": return `${label(v.x)}: ${names}`
    case "slicer": return label(v.x)
    case "histogram": return label(v.y)
    case "text": return "Text"
    case "section": return SECTION_TITLES[v.section ?? ""] ?? "Section"
    case "analysis": {
      const s = v.source
      if (!s) return "Analysis"
      const named = (key: string) => variableLabel(key, variables)
      if (s.kind === "multivariate") return `${METHODS.find(m => m.value === s.x)?.title ?? s.x}${s.y ? `: ${named(s.y)}` : ""}`
      if (s.kind === "periods") return `${named(s.x)}: compared with ${periodName(s.other_period_id ?? "") ?? "another period"}`
      return s.y ? `${named(s.x)} and ${named(s.y)}` : named(s.x)
    }
    case "box": case "violin": case "strip": return v.x ? `${label(v.y)} by ${label(v.x).toLowerCase()}` : label(v.y)
    default: return `${label(v.x)} and ${label(v.y).toLowerCase()}`
  }
}

const blank = (type: VisualType, at: [number, number, number, number], rest: Partial<Visual> = {}): Visual => ({
  id: newId(), type, title: "", x: null, y: null, measures: [], mode: "stacked", minimum: false, text: "", note: "", filters: [],
  left: at[0], top: at[1], width: at[2], height: at[3], ...rest,
})
/** How big each section of the overview starts */
export const SECTION_SIZES: Record<string, [number, number]> = {
  figures: [12, 5], distribution: [12, 15], groups: [12, 15], parts: [6, 9], statuses: [6, 9], items: [12, 12], person: [12, 12], "person-chart": [12, 10],
}
export const sectionVisual = (section: string): Visual => blank("section", [0, 0, ...SECTION_SIZES[section]], { section })
export const analysisVisual = (source: AnalysisSource, plot: string): Visual => blank("analysis", [0, 0, ...VISUALS.analysis.size], {
  plot,
  // In a fixed order and only what's used, so the same analysis is always written the same way
  source: {
    kind: source.kind, x: source.x, y: source.y ?? null, variables: source.variables ?? [], clusters: source.clusters ?? null, impute: source.impute ?? false,
    other_period_id: source.other_period_id ?? null, other_form_ref: source.other_form_ref ?? null,
  },
})

const cards = (): Visual[] => ["people", "submitted", "median_score", "meets"].map((id, i) => blank("card", [i * 3, 0, 3, 3], { measures: [id] }))
const newPage = (name: string, visuals: Visual[], drill: Drill | null = null): Page => ({ id: newId(), name, drill, visuals, filters: [] })

export const emptyPage = (name: string) => newPage(name, [])

/** "Blank", or a page per level, linked: choosing a faculty, department or person opens its page */
export function template(kind: "blank" | "levels", g: (text: string) => string = text => text): Definition {
  const pages = kind === "blank" ? [newPage("Page 1", [])] : [
    newPage(g("University"), [...cards(), blank("bar", [0, 3, 6, 7], { x: "faculty", measures: ["median_score"] }),
      blank("histogram", [6, 3, 6, 8], { y: "score", minimum: true }), blank("stacked", [0, 10, 6, 8], { x: "faculty", y: "status", mode: "shares" }),
      blank("test", [6, 11, 6, 7], { x: "faculty", y: "score" })]),
    newPage(g("Faculty"), [...cards(), blank("slicer", [0, 3, 3, 8], { x: "faculty" }), blank("box", [3, 3, 9, 8], { x: "department", y: "score", minimum: true }),
      blank("table", [0, 11, 12, 8], { x: "department", measures: ["people", "median_score", "meets", "rejection"] })], "faculty"),
    newPage(g("Department"), [...cards(), blank("slicer", [0, 3, 3, 8], { x: "department" }), blank("table", [3, 3, 9, 8], { x: "person", measures: ["median_score", "entries", "citations"] }),
      blank("scatter", [0, 11, 6, 9], { x: "entries", y: "score" }), blank("strip", [6, 11, 6, 7], { x: "position", y: "score" })], "department"),
    newPage(g("Person"), [blank("slicer", [0, 0, 3, 8], { x: "person" }), ...["median_score", "median_claimed", "entries"].map((id, i) => blank("card", [3 + i * 3, 0, 3, 3], { measures: [id] })),
      blank("table", [3, 3, 9, 5], { x: "person", measures: ["median_score", "entries", "wos", "citations", "outputs"] })], "person"),
  ]
  return { period_id: null, form_ref: null, include: "submitted", level: "university", unit_id: null, person_id: null, language: "en", colour: null, pages, filters: [], measures: [], bookmarks: [] }
}
