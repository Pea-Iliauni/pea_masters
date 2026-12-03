/** A report as Excel: one sheet per page, with every visual's numbers under its title */
import type { Cell } from "write-excel-file/browser"
import { bars, bins, categories, counts, filtersFor, groups, inOrder, keep, measure, numbersOf, text, type Choice, type Definition, type Filter, type Measure, type Page, type Visual } from "./report-model"
import { type Analysis, type Dashboard, type Row, type Variable } from "./statistics"
import { analysisSheet, NOTES, sectionSheet } from "./statistics-report"

type Line = Cell[]

/** What the server worked out for a block */
export type Shown = { analysis: Analysis } | { dashboard: Dashboard } | { error: string } | undefined
/** Cells with what people wrote themselves: never translated */
const own = new WeakSet<object>()
const mine = (value: string, fontWeight?: "bold"): Cell => {
  const cell = { value, ...(fontWeight ? { fontWeight } : {}) }
  own.add(cell)
  return cell
}
const bold = (value: string): Cell => ({ value, fontWeight: "bold" })

function linesOf(v: Visual, rows: Row[], variables: Variable[], measures: Measure[], answer: Shown): Line[] {
  const label = (key?: string | null) => variables.find(x => x.key === key)?.label ?? ""
  const own = v.measures.flatMap(id => measures.find(m => m.id === id) ?? [])
  const x = v.x ?? "", y = v.y ?? ""
  switch (v.type) {
    case "card": return own.map(m => [m.name, measure(m, rows)])
    case "bar": return own[0] ? [[bold(label(x)), bold(own[0].name)], ...bars(rows, x, own[0]).map((b): Line => [b.label, b.value])] : []
    case "table": return [[bold(label(x)), ...own.map(m => bold(m.name))], ...categories(rows, x).map((c): Line => [c, ...own.map(m => measure(m, rows.filter(r => text(r[x]) === c)))])]
    case "stacked": case "heatmap": {
      const c = counts(rows, x, y)
      return [[bold(label(x)), ...c.columns.map(bold)], ...c.rows.map((r, i): Line => [r, ...c.counts[i]])]
    }
    case "histogram": {
      const values = numbersOf(rows, y)
      return values.length ? [[bold("From"), bold("To"), bold("People")], ...bins(values).map((b): Line => [b.from, b.to, b.count])] : []
    }
    case "box": case "violin": case "strip":
      return [[bold(v.x ? label(x) : "Group"), bold("People"), bold("Average"), bold("Lowest"), bold("Q1"), bold("Median"), bold("Q3"), bold("Highest")],
        ...groups(rows, y, v.x).map((g): Line => [g.label, g.n, g.mean, Math.min(...g.values), g.box.q1, g.median, g.box.q3, Math.max(...g.values)])]
    case "scatter":
      return [[bold("Person"), bold(label(x)), bold(label(y))], ...rows.filter(r => typeof r[x] === "number" && typeof r[y] === "number").map((r): Line => [text(r.person), r[x] as number, r[y] as number])]
    case "text": return v.text ? [[mine(v.text)]] : []
    case "section": return answer && "dashboard" in answer && v.section ? sectionSheet(v.section, answer.dashboard) : []
    case "analysis": return answer && "analysis" in answer ? analysisSheet(answer.analysis).slice(1) : [["This couldn't be worked out."]]
    case "test": {
      const test = answer && "analysis" in answer ? answer.analysis : null
      if (!test || !("verdict" in test)) return []
      const tests = "tests" in test ? test.tests ?? [] : []
      return [[test.verdict ?? ""], ...tests.map((t): Line => [t.name, t.statistic, t.p, t.used ? "Used" : ""]), ...test.warnings.map((w): Line => [w])]
    }
    default: return []
  }
}

/** A filter in words */
export function filterText(f: Filter, variables: Variable[]): string {
  const label = variables.find(v => v.key === f.field)?.label ?? f.field
  if (f.values) return `${label}: ${f.values.join(", ") || "nothing"}`
  return `${label}: ${f.min ?? "any"} to ${f.max ?? "any"}`
}

export async function downloadReport(info: { name: string; period: string; form: string; people: string; downloadedBy: string }, definition: Definition, rows: Row[], variables: Variable[], measures: Measure[],
  state: (page: Page) => { choices: Choice[]; carried: Filter[] }, answerOf: (v: Visual, rows: Row[]) => Shown, nameOf: (v: Visual) => string, t: (text: string) => string) {
  const { default: writeExcelFile } = await import("write-excel-file/browser")
  const about: Line[] = [[mine(info.name, "bold")], ["Period", mine(info.period)], ["Form", info.form], ["People", info.people], ["Downloaded by", mine(info.downloadedBy)], ["Downloaded", { value: new Date(), format: "yyyy-mm-dd hh:mm" }],
    ...definition.filters.map((f): Line => ["Filter", filterText(f, variables)]), [null],
    [bold("Reading the figures")], ...NOTES.map((note): Line => [note])]
  const sheets = definition.pages.map((page, i) => {
    const { choices, carried } = state(page)
    const lines: Line[] = [[mine(page.name, "bold")], ...[...page.filters, ...carried, ...choices].map((f): Line => ["Filter", filterText(f, variables)]), [null]]
    for (const v of inOrder(page.visuals).filter(v => v.type !== "slicer")) {
      const shown = keep(rows, filtersFor(definition, page, v, choices, carried))
      lines.push([mine(nameOf(v), "bold")], ...(v.note ? [["Note", mine(v.note)]] : []), ...v.filters.map((f): Line => ["Filter", filterText(f, variables)]), ...linesOf(v, shown, variables, measures, answerOf(v, shown)), [null])
    }
    return { sheet: `${i + 1}. ${page.name.replace(/[\\/:*?"<>|[\]]+/g, " ")}`.slice(0, 31).trim(), data: lines, columns: [{ width: 44 }, ...Array.from({ length: 8 }, () => ({ width: 18 }))] }
  })
  const told = (cell: Cell): Cell => typeof cell === "string" ? t(cell)
    : cell && typeof cell === "object" && "value" in cell && typeof cell.value === "string" && !own.has(cell) ? { ...cell, value: t(cell.value) } as Cell : cell
  const inWords = (lines: Line[]) => lines.map(line => line.map(told))
  const name = `${info.name} - ${info.period}`.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 150)
  await writeExcelFile([{ sheet: "About", data: inWords(about), columns: [{ width: 20 }, { width: 90 }] }, ...sheets.map(s => ({ ...s, data: inWords(s.data) }))]).toFile(`${name}.xlsx`)
}
