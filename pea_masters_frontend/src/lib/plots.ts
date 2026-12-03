/**
 * Which plots suit which values in Statistics, and the small sums behind them. A number can be cut into bands, so
 * numbers can also be drawn the way categories are: that's what makes every sensible plot available for every pair.
 */
import { msg } from "./i18n/msg"
import type { AnalysisSource, Box, Point, Variable } from "./statistics"

export type Plot =
  | "histogram" | "density" | "box" | "violin" | "strip" | "cumulative" | "qq" | "bars" | "shares" | "scatter" | "line"
  | "means" | "medians" | "heatmap" | "grouped" | "stacked" | "slope" | "change"
  | "matrix" | "pairs" | "coefficients" | "residuals" | "interaction" | "biplot" | "scree" | "loadings" | "clusters" | "profiles"

export const PLOT_LABELS: Record<Plot, string> = {
  histogram: msg("Histogram"), density: msg("Density curve"), box: msg("Box plot"), violin: msg("Violin plot"), strip: msg("Dots, one per person"),
  cumulative: msg("Cumulative curve"), qq: msg("Q–Q plot"), bars: msg("Bar chart"), shares: msg("Shares (100% bars)"), scatter: msg("Scatter plot"),
  line: msg("Line chart"), means: msg("Means (bars)"), medians: msg("Medians (bars)"), heatmap: msg("Heat map"), grouped: msg("Grouped bars (counts)"),
  stacked: msg("Stacked bars"), slope: msg("A line per person"), change: msg("Change per person"),
  matrix: msg("Colour table"), pairs: msg("Scatter plot of every pair"), coefficients: msg("Estimates with their range"), residuals: msg("Errors"),
  interaction: msg("Lines of the averages"), biplot: msg("Map of people"), scree: msg("Share of each pattern"), loadings: msg("What each pattern is made of"),
  clusters: msg("Map of the groups"), profiles: msg("Profile of each group"),
}

export const PERIOD_PLOTS: Plot[] = ["slope", "change", "box"]

export const METHOD_PLOTS: Record<string, Plot[]> = {
  correlation: ["matrix", "pairs"], regression: ["coefficients", "residuals", "qq"], anova: ["interaction", "grouped"],
  pca: ["biplot", "scree", "loadings"], clusters: ["clusters", "profiles"],
}

export function plotsFor(x?: Pick<Variable, "kind">, y?: Pick<Variable, "kind">): Plot[] {
  if (!x) return []
  if (!y) return x.kind === "number" ? ["histogram", "density", "box", "violin", "strip", "cumulative", "qq"] : ["bars", "shares"]
  if (x.kind === "number" && y.kind === "number") return ["scatter", "line", "box", "violin", "means", "medians", "heatmap"]
  if (x.kind === "category" && y.kind === "category") return ["heatmap", "grouped", "stacked", "shares"]
  return ["box", "violin", "strip", "means", "medians", "heatmap", "stacked", "shares"]
}

/** A variable's kind, also when it's transformed ("log:citations") */
export function variableKind(key: string, variables: Variable[]): Pick<Variable, "kind"> | undefined {
  if (key.startsWith("band:") || key.startsWith("cross:")) return { kind: "category" }
  return key.startsWith("log:") || key.startsWith("z:") ? { kind: "number" } : variables.find(v => v.key === key)
}

/** The plots an analysis can be drawn with */
export function plotsOf(source: AnalysisSource, variables: Variable[]): Plot[] {
  if (source.kind === "periods") return PERIOD_PLOTS
  if (source.kind === "multivariate") return METHOD_PLOTS[source.x] ?? []
  return plotsFor(variableKind(source.x, variables), source.kind === "bivariate" && source.y ? variableKind(source.y, variables) : undefined)
}

export type Group = { label: string; n: number; values: number[]; mean: number; median: number; box: Box }

/** The value a share of the way through the sorted values, between two of them when needed (as NumPy does) */
export function quantile(sorted: number[], share: number): number {
  const at = share * (sorted.length - 1)
  const low = Math.floor(at)
  return sorted[low] + (at - low) * ((sorted[low + 1] ?? sorted[low]) - sorted[low])
}

export function boxOf(values: number[]): Box {
  const sorted = [...values].sort((a, b) => a - b)
  const q1 = quantile(sorted, 0.25), q3 = quantile(sorted, 0.75), reach = 1.5 * (q3 - q1)
  const inside = sorted.filter(v => v >= q1 - reach && v <= q3 + reach)
  return { min: inside[0], q1, median: quantile(sorted, 0.5), q3, max: inside[inside.length - 1], outliers: sorted.filter(v => v < q1 - reach || v > q3 + reach) }
}

export function groupOf(label: string, values: number[]): Group {
  const box = boxOf(values)
  return { label, n: values.length, values, mean: values.reduce((sum, v) => sum + v, 0) / values.length, median: box.median, box }
}

const short = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

/**
 * Up to four bands of about the same number of people, lowest first. A value is always in one band only, so the same
 * values never end up in two. Values that take only a few different numbers (0, 1, 2 articles) keep one band each.
 */
export function bandsOf(values: number[]): { labels: string[]; of: (value: number) => number } {
  const sorted = [...values].sort((a, b) => a - b)
  const different = [...new Set(sorted)]
  if (different.length <= 5) return { labels: different.map(short), of: v => different.indexOf(v) }
  const cuts = [...new Set([0.25, 0.5, 0.75].map(share => quantile(sorted, share)))]
  const raw = (v: number) => cuts.filter(cut => v > cut).length
  const used = [...new Set(sorted.map(raw))].sort((a, b) => a - b)
  const labels = used.map(band => {
    const mine = sorted.filter(v => raw(v) === band)
    return mine[0] === mine[mine.length - 1] ? short(mine[0]) : `${short(mine[0])} to ${short(mine[mine.length - 1])}`
  })
  return { labels, of: v => used.indexOf(raw(v)) }
}

/** The second number, grouped by bands of the first */
export function groupsByBand(points: Point[]): Group[] {
  const bands = bandsOf(points.map(p => p.x))
  return bands.labels.map((label, i) => groupOf(label, points.filter(p => bands.of(p.x) === i).map(p => p.y)))
}

export type Counts = { rows: string[]; columns: string[]; counts: number[][] }

/** How many people are in each combination of bands of two numbers */
export function countsByBands(points: Point[]): Counts {
  const a = bandsOf(points.map(p => p.x)), b = bandsOf(points.map(p => p.y))
  return { rows: a.labels, columns: b.labels, counts: a.labels.map((_, i) => b.labels.map((_, j) => points.filter(p => a.of(p.x) === i && b.of(p.y) === j).length)) }
}

/** How many people of each group are in each band of the number */
export function countsByGroup(groups: { label: string; values: number[] }[]): Counts {
  const bands = bandsOf(groups.flatMap(g => g.values))
  return { rows: groups.map(g => g.label), columns: bands.labels, counts: groups.map(g => bands.labels.map((_, j) => g.values.filter(v => bands.of(v) === j).length)) }
}

/** Series have eight distinct colours: with more columns, the smallest are added up as "Other" */
export function foldColumns({ rows, columns, counts }: Counts, most = 8): Counts {
  if (columns.length <= most) return { rows, columns, counts }
  const totals = columns.map((_, j) => counts.reduce((sum, row) => sum + row[j], 0))
  const kept = columns.map((_, j) => j).sort((a, b) => totals[b] - totals[a]).slice(0, most - 1).sort((a, b) => a - b)
  return {
    rows, columns: [...kept.map(j => columns[j]), "Other"],
    counts: counts.map(row => [...kept.map(j => row[j]), row.reduce((sum, c, j) => sum + (kept.includes(j) ? 0 : c), 0)]),
  }
}

/** A smooth curve of where the values are (Gaussian kernels, Silverman's width); null when they don't vary */
export function densityOf(values: number[], steps = 48): Point[] | null {
  const n = values.length
  const mean = values.reduce((sum, v) => sum + v, 0) / n
  const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1))
  if (n < 3 || !(sd > 0)) return null
  const width = sd * ((3 * n) / 4) ** -0.2
  const low = Math.min(...values), high = Math.max(...values)
  return Array.from({ length: steps }, (_, i) => {
    const x = low + ((high - low) * i) / (steps - 1)
    return { x, y: values.reduce((sum, v) => sum + Math.exp(-0.5 * ((x - v) / width) ** 2), 0) / (n * width * Math.sqrt(2 * Math.PI)) }
  })
}

/** The share of people (%) with each value or less */
export function cumulativeOf(values: number[]): Point[] {
  const sorted = [...values].sort((a, b) => a - b)
  return [...new Set(sorted)].map(x => ({ x, y: (100 * sorted.filter(v => v <= x).length) / sorted.length }))
}

/** One point per value of the first number: the average of the second */
export function meanLine(points: Point[]): Point[] {
  return [...new Set(points.map(p => p.x))].sort((a, b) => a - b).map(x => {
    const ys = points.filter(p => p.x === x).map(p => p.y)
    return { x, y: ys.reduce((sum, v) => sum + v, 0) / ys.length }
  })
}
