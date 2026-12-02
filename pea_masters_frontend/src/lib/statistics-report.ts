/**
 * The statistics report as Excel: the sections and analyses chosen on Administration → Statistics, one sheet each,
 * with an About sheet saying what the figures are. Numbers stay numbers, so they can be checked and reused.
 * (The PDF is the same report printed: Pages/Statistics/StatisticsReport.tsx.)
 */
import type { Cell } from "write-excel-file/browser"
import type { Analysis, Comparison, Crosstab, Dashboard, Frequencies, PeriodComparison, Univariate } from "./statistics"

type Row = Cell[]
const bold = (value: string): Cell => ({ value, fontWeight: "bold" })
const num = (value: number | null | undefined): Cell => (value === null || value === undefined ? null : value)

export type ReportMeta = {
  title: string
  period: string
  form: string
  include: string
  level: string
  downloadedBy: string
  /** The board's name, when the report comes from one */
  board?: string
}

/** What the report holds, in the board's order: sections of the overview and analyses, each with its note */
export type ReportPart =
  | { type: "section"; id: string; note: string }
  | { type: "analysis"; number: number; analysis: Analysis; plot: string; note: string }

export const SECTION_TITLES: Record<string, string> = {
  figures: "Key figures", distribution: "Score distribution", groups: "Groups compared", parts: "Parts of the form",
  statuses: "Where the forms are", items: "Items", person: "Person compared", "person-chart": "Person against the department",
}

const NOTES = [
  "Only submitted forms have scores: drafts stay private. Score: approved entries within the form's limits; final score: set when a form is approved.",
  "Median: the middle value. IQR: the middle half of the values (Q1 to Q3). SD: standard deviation. Skewness above 0: a long tail of high values.",
  "Outliers are flagged by Tukey's rule (beyond 1.5 IQR) or |z| > 3, and never removed.",
  "Tests: Welch's t-test or Mann–Whitney (two groups), ANOVA or Kruskal–Wallis (more), chosen by whether the values look normal; chi-square or Fisher's exact test for two categories. p < 0.05 is read as unlikely to be chance.",
  "Comparing periods: the same people before and now (paired t-test or Wilcoxon). Corrected p values allow for testing many values at once (Holm).",
  "Effect sizes (Cohen's d, η², Cramér's V) say how large a difference is; with small groups, a large effect can still be chance.",
  "A relationship between two values isn't a cause.",
  "Contains personal data from PEA. Keep it where only the people who need it can open it, and delete it when it's no longer needed.",
]

function summaryRows(u: Univariate): Row[] {
  return [
    ["People (n)", u.n], ["Missing", u.missing], ["Mean", num(u.mean)], ["Median", num(u.median)],
    ["Mode", u.mode?.length ? u.mode.join(", ") : "none repeats"], ["Standard deviation", num(u.sd)],
    ["Variance", num(u.variance)], ["Lowest", num(u.min)], ["Highest", num(u.max)], ["Range", num(u.range)],
    ["Q1", num(u.q1)], ["Q3", num(u.q3)], ["IQR", num(u.iqr)], ["Coefficient of variation (%)", num(u.cv)],
    ["Skewness", num(u.skewness)], ["Kurtosis (excess)", num(u.kurtosis)], ["Shape", u.shape ?? ""],
    ["Normality", u.normality?.verdict ?? ""],
  ]
}

function testRows(result: Pick<Comparison, "tests" | "effect" | "verdict" | "warnings">): Row[] {
  return [
    ...(result.verdict ? [[bold("Verdict"), result.verdict]] : []),
    ...(result.tests ? [[bold("Test"), bold("Statistic"), bold("p"), bold("Used")], ...result.tests.map((t): Row => [t.name, num(t.statistic), num(t.p), t.used ? "Yes" : ""])] : []),
    ...(result.effect ? [[`${result.effect.name} (effect size)`, num(result.effect.value), result.effect.size]] : []),
    ...result.warnings.map((w): Row => ["Warning", w]),
  ]
}

function groupRows(c: Comparison): Row[] {
  return [[bold("Group"), bold("n"), bold("Mean"), bold("Median"), bold("SD"), bold("Q1"), bold("Q3"), bold("Lowest"), bold("Highest")],
    ...c.groups.map((g): Row => [g.label, g.n, num(g.mean), num(g.median), num(g.sd), num(g.box.q1), num(g.box.q3), num(g.box.min), num(g.box.max)])]
}

function sectionSheet(id: string, board: Dashboard): Row[] {
  const k = board.kpis
  switch (id) {
    case "figures":
      return [["People", k.people], ["Submitted", k.submitted], ["Approved", k.approved], ["Median score", num(k.median_score)],
        ["Total minimum", num(board.total_minimum)], ["Meet the total minimum (% of submitted)", num(k.meets_minimum)]]
    case "distribution": {
      const d = board.distribution
      return [...summaryRows(d), [null],
        [bold("From"), bold("To"), bold("People")], ...(d.histogram ?? []).map((b): Row => [b.from, b.to, b.count]), [null],
        ...(d.outliers?.length ? [[bold("Unusual value"), bold("Person"), bold("Rule")], ...d.outliers.map((o): Row => [o.value, o.name, o.rule])] : []),
        ...d.warnings.map((w): Row => ["Warning", w])]
    }
    case "groups":
      return board.groups ? [[`By ${board.groups.by}`], ...groupRows(board.groups), [null], ...testRows(board.groups)] : []
    case "parts":
      return [[bold("Part"), bold("Median"), bold("Mean"), bold("Minimum"), bold("Cap"), bold("Meet the minimum (%)"), bold("People")],
        ...board.parts.map((p): Row => [p.label, num(p.median), num(p.mean), num(p.min), num(p.cap), num(p.meets), p.n])]
    case "statuses":
      return [[bold("Status"), bold("People"), bold("%")], ...board.statuses.bars.map((b): Row => [b.label, b.count, b.percent])]
    case "items":
      return [[bold("Item"), bold("Entries"), bold("Approved"), bold("Rejected"), bold("Rejection rate (%)")],
        ...board.items.map((i): Row => [i.label, i.entries, i.approved, i.rejected, num(i.rejection_rate)])]
    case "person": { // the chart section has the same numbers: one sheet for both
      const p = board.person
      if (!p) return []
      return [[bold(p.name), `${p.department} · ${p.status}`],
        [bold(""), bold(p.name), bold("Minimum"), bold("Department median"), bold("Percentile in department"), bold("Median (everyone)"), bold("Percentile (everyone)")],
        ...p.compare.map((c): Row => [c.label, num(c.value), num(c.minimum), num(c.department_median), num(c.department_percentile), num(c.median), num(c.percentile)])]
    }
    default:
      return []
  }
}

export function analysisTitle(analysis: Analysis) {
  if (analysis.kind === "periods") return `${analysis.x_label}: ${analysis.before.name} and ${analysis.now.name}`
  return analysis.y_label ? `${analysis.x_label} and ${analysis.y_label}` : analysis.x_label
}

function periodRows(c: PeriodComparison): Row[] {
  return [
    ["Before", c.before.name], ["Now", c.now.name], ["People in both", c.both], ["Only before", c.only_before], ["Only now", c.only_now],
    ["With this value in both", c.n], ["Rose", c.rose], ["Fell", c.fell], ["Same", c.same], [null],
    ...testRows({ ...c, effect: c.effect ?? undefined }), [null],
    ...(c.meets ? [["Meet the total minimum before (%)", c.meets.before], ["Meet the total minimum now (%)", c.meets.now], ["Newly meet it", c.meets.gained], ["No longer meet it", c.meets.lost], ["McNemar p", num(c.meets.p)], [null]] as Row[] : []),
    ...(c.groups.length ? [[bold("Group"), bold("People"), bold("Median before"), bold("Median now"), bold("Average change")], ...c.groups.map((g): Row => [g.label, g.n, g.before, g.now, g.change]), [null]] : []),
    [bold("Value"), bold("People in both"), bold("Median before"), bold("Median now"), bold("Average change"), bold("p"), bold("p corrected"), bold("Median before (everyone)"), bold("Median now (everyone)")],
    ...c.measures.map((m): Row => [m.label, m.n, num(m.before), num(m.now), num(m.change), num(m.p), num(m.p_corrected), num(m.all_before), num(m.all_now)]), [null],
    [bold("Person"), bold("Department"), bold("Before"), bold("Now"), bold("Change")],
    ...c.people.map((p): Row => [p.name, p.department, p.before, p.now, p.change]),
  ]
}

function analysisSheet(analysis: Analysis): Row[] {
  const head: Row[] = [[bold(analysisTitle(analysis))]]
  switch (analysis.kind) {
    case "univariate-number": {
      const u = analysis as Univariate
      return [...head, ...summaryRows(u), [null],
        ...(u.outliers?.length ? [[bold("Unusual value"), bold("Person"), bold("Rule")], ...u.outliers.map((o): Row => [o.value, o.name, o.rule])] : []),
        ...u.warnings.map((w): Row => ["Warning", w])]
    }
    case "univariate-category": {
      const f = analysis as Frequencies
      return [...head, [bold("Category"), bold("People"), bold("%")], ...f.bars.map((b): Row => [b.label, b.count, b.percent]),
        [null], ["Most common", f.mode ?? ""], ["Without a value", f.missing]]
    }
    case "number-number": {
      const c = analysis
      return [...head, ...(c.verdict ? [[bold("Verdict"), c.verdict]] : []),
        [bold("Measure"), bold("Value"), bold("p")],
        ["Spearman ρ", num(c.spearman?.rho), num(c.spearman?.p)], ["Pearson r", num(c.pearson?.r), num(c.pearson?.p)],
        ["Kendall τ", num(c.kendall?.tau), num(c.kendall?.p)],
        ...(c.line ? [["Trend line: slope", c.line.slope], ["Trend line: intercept", c.line.intercept], ["R²", c.line.r2]] : []),
        [null], [bold("Person"), bold(c.x_label), bold(c.y_label ?? "")], ...c.points.map((p): Row => [p.label ?? "", p.x, p.y]),
        ...c.warnings.map((w): Row => ["Warning", w])]
    }
    case "periods":
      return [...head, ...periodRows(analysis)]
    case "category-number":
      return [...head, ...groupRows(analysis as Comparison), [null], ...testRows(analysis as Comparison)]
    default: {
      const t = analysis as Crosstab & Analysis
      return [...head, [bold(t.x_label), ...t.columns.map(bold)], ...t.rows.map((r, i): Row => [r, ...t.counts[i]]), [null],
        ...(t.row_percent ? [[bold("Share of each row (%)"), ...t.columns.map(bold)], ...t.rows.map((r, i): Row => [r, ...t.row_percent![i]])] : []),
        [null], ...testRows(t)]
    }
  }
}

const noted = (note: string, rows: Row[]): Row[] => (note ? [[bold("Note"), note], [null], ...rows] : rows)
const COLUMNS = [{ width: 44 }, ...Array.from({ length: 8 }, () => ({ width: 16 }))]

export async function downloadStatisticsReport(meta: ReportMeta, board: Dashboard, parts: ReportPart[]) {
  const { default: writeExcelFile } = await import("write-excel-file/browser")
  const about: Row[] = [
    [bold(meta.title)], ...(meta.board ? [["Board", meta.board]] : []), ["Period", meta.period], ["Form", meta.form],
    ["Which forms count", meta.include], ["People", meta.level], ["Downloaded by", meta.downloadedBy],
    ["Downloaded", { value: new Date(), format: "yyyy-mm-dd hh:mm" }],
    [null], [bold("Reading the figures")], ...NOTES.map((note): Row => [note]),
  ]
  const sheets = [
    { sheet: "About", data: about, columns: [{ width: 26 }, { width: 110 }] },
    ...parts.map(part => part.type === "section"
      ? { sheet: SECTION_TITLES[part.id] ?? part.id, data: sectionSheet(part.id, board), note: part.note }
      : { sheet: `Analysis ${part.number}`, data: analysisSheet(part.analysis), note: part.note })
      .filter(sheet => sheet.data.length > 0)
      .map(sheet => ({ sheet: sheet.sheet, data: noted(sheet.note, sheet.data), columns: COLUMNS })),
  ]
  const name = `${meta.board || meta.title} - ${meta.period} - ${meta.level}`.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 150)
  await writeExcelFile(sheets).toFile(`${name}.xlsx`)
}
