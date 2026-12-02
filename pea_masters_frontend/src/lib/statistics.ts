/** Administration → Statistics (app/statistics.py): the server builds the dataset and works out every statistic. */
import { api } from "./api"
import type { EvaluationPeriod, Localized } from "./evaluations"

export type Include = "approved" | "submitted" | "sent"
export type Level = "university" | "faculty" | "department" | "person"

export type EvaluationSet = { period_id: string; form_ref: string; include: Include; unit_ids: string[] }

export type SetChoice = {
  period: EvaluationPeriod
  forms: { form_ref: string; name: Localized; sent: number; submitted: number; approved: number }[]
}

export type Variable = { key: string; label: string; kind: "number" | "category"; group: string; note: string; source?: string }

export type Row = { person_id: string; name: string; email: string } & Record<string, string | number | null | undefined>

export type Box = { min: number; q1: number; median: number; q3: number; max: number; outliers: number[] }
export type Bin = { from: number; to: number; count: number }
export type Point = { x: number; y: number; label?: string }

export type Test = { name: string; statistic: number | null; p: number | null; dof?: number; used: boolean }
export type Effect = { name: string; value: number | null; size: string }

export type Univariate = {
  kind: "univariate-number"
  n: number; missing: number; warnings: string[]
  mean?: number; median?: number; mode?: number[]; sd?: number; variance?: number; min?: number; max?: number
  range?: number; q1?: number; q3?: number; iqr?: number; cv?: number | null; skewness?: number | null
  kurtosis?: number | null; shape?: string
  normality?: { test: string; statistic: number; p: number; normal: boolean; verdict: string }
  points?: { name: string; value: number }[]
  box?: Box; histogram?: Bin[]; qq?: Point[]; density?: Point[]
  outliers?: { name: string; value: number; rule: string }[]
}

export type Frequencies = {
  kind: "univariate-category"
  n: number; missing: number; categories: number; mode: string | null; warnings: string[]
  bars: { label: string; count: number; percent: number }[]; rare: string[]
}

export type Correlation = {
  kind: "number-number"; n: number; warnings: string[]; points: Point[]
  pearson?: { r: number; p: number }; spearman?: { rho: number; p: number }; kendall?: { tau: number; p: number }
  line?: { slope: number; intercept: number; r2: number }; verdict?: string
}

export type GroupStats = { label: string; n: number; mean: number; median: number; sd: number | null; box: Box; values: number[] }
export type Comparison = {
  kind: "category-number"; group: string; value: string; n: number; groups: GroupStats[]; warnings: string[]
  tests?: Test[]; effect?: Effect; verdict?: string
}

export type Crosstab = {
  kind: "category-category"; n: number; rows: string[]; columns: string[]; counts: number[][]; warnings: string[]
  row_percent?: number[][]; tests?: Test[]; effect?: Effect; verdict?: string
}

/** The same people in two periods (app/statistics_periods.py): "before" is always the earlier one */
export type PeriodComparison = {
  kind: "periods"; n: number; warnings: string[]; before: EvaluationPeriod; now: EvaluationPeriod
  people: { id: string; name: string; department: string; faculty: string; before: number; now: number; change: number }[]
  both: number; only_before: number; only_now: number; rose: number; fell: number; same: number
  boxes: { label: string; n: number; box: Box }[]
  by: string | null; groups: { label: string; n: number; before: number; now: number; change: number }[]
  measures: { key: string; label: string; n: number; before: number | null; now: number | null; change: number | null; p: number | null; p_corrected: number | null; all_before: number | null; all_before_n: number; all_now: number | null; all_now_n: number }[]
  meets: { n: number; before: number; now: number; gained: number; lost: number; p: number | null } | null
  tests: Test[]; effect: Effect | null; verdict: string
}

type Several = { n: number; left_out: number; filled: number; warnings: string[]; verdict: string }
export type CorrelationMatrix = Several & {
  kind: "multi-correlation"; variables: string[]; matrix: number[][]
  pairs: { a: string; b: string; rho: number; pearson: number; p: number }[]; points: { name: string; values: number[] }[]
}
export type Regression = Several & {
  kind: "multi-regression"; outcome: string; intercept: number; references: string[]
  coefficients: { key: string; label: string; b: number; se: number; t: number; p: number; low: number; high: number; beta: number; vif: number | null }[]
  r2: number; r2_adjusted: number; r2_predicted: number | null; f: number; p: number
  influential: { name: string; cook: number; r2_without: number | null }[]; residuals: Point[]; qq: Point[]
}
export type TwoWayAnova = Several & {
  kind: "multi-anova"; outcome: string; factors: string[]; rows: string[]; columns: string[]
  effects: { label: string; ss: number | null; df: number; f: number | null; p: number | null; eta: number | null }[]
  cells: { a: string; b: string; n: number; mean: number; sd: number | null }[]
}
export type Pca = Several & {
  kind: "multi-pca"; variables: string[]; share: number[]; loadings: number[][]
  points: { name: string; faculty: string; department: string; x: number; y: number }[]
}
export type Clusters = Several & {
  kind: "multi-clusters"; variables: string[]; k: number; silhouette: number; tried: { k: number; silhouette: number }[]; share: number[]
  groups: { label: string; n: number; means: number[]; z: number[]; people: string[]; departments: [string, number][] }[]
  points: { name: string; group: string; department: string; x: number; y: number }[]
}
export type SeveralResult = CorrelationMatrix | Regression | TwoWayAnova | Pca | Clusters

export type Analysis = (Univariate | Frequencies | Correlation | Comparison | Crosstab | PeriodComparison | SeveralResult) & {
  x: string; y: string | null; x_label: string; y_label: string | null
}

export type Dashboard = {
  period: EvaluationPeriod
  form_name: Localized | null
  variables: Variable[]
  kpis: { people: number; submitted: number; approved: number; median_score: number | null; meets_minimum: number | null }
  score_key: string
  total_minimum: number | null
  distribution: Univariate
  statuses: Frequencies
  parts: { id: string; label: string; n: number; mean: number | null; median: number | null; min: number | null; cap: number | null; meets: number | null }[]
  items: { id: string; label: string; entries: number; approved: number; rejected: number; rejection_rate: number | null }[]
  groups?: Comparison & { by: string }
  /** Everyone in the set, for the Person level */
  people: { id: string; name: string; department: string }[]
  person?: {
    name: string; department: string; status: string; department_size: number
    entries: { entries: number | null; approved: number | null; rejected: number | null }
    compare: { key: string; label: string; value: number | null; department_median: number | null; median: number | null; department_percentile: number | null; percentile: number | null; minimum: number | null }[]
  }
}

export type DatasetOut = {
  period: EvaluationPeriod
  form_name: Localized | null
  total_minimum: number | null
  variables: Variable[]
  rows: Row[]
  overview: {
    rows: number; variables: number; numbers: number; categories: number
    missing: { key: string; label: string; kind: string; missing: number; percent: number | null }[]
    groups: { department: string; people: number; not_submitted: number; small: boolean }[]
    missing_by_department: { key: string; label: string; cells: { department: string; people: number; missing: number }[]; p: number | null; uneven: boolean }[]
    duplicates: { dois: { name: string; doi: string; times: number }[]; names: { name: string; email: string }[] }
  }
  generated_at: string
}

/** One thing in a board (and its report), in order: an overview section, or an analysis worked out again when opened */
export type BoardItem =
  | { type: "section"; section: string; note: string }
  | ({ type: "analysis"; plot: string; note: string } & AnalysisSource)

export type AnalysisKind = "univariate" | "bivariate" | "periods" | "multivariate"
/** What an analysis is worked out from; the plot only changes how it's drawn */
export type AnalysisSource = {
  kind: AnalysisKind; x: string; y: string | null; other_period_id?: string | null; other_form_ref?: string | null
  /** Several variables: x is the method and y what it explains */
  variables?: string[]; clusters?: number | null; impute?: boolean
}

/** What a board keeps: the setup, never figures (app/statistics_boards.py) */
export type BoardDefinition = {
  period_id: string | null; form_ref: string | null; include: Include; level: Level
  unit_id: string | null; person_id: string | null; items: BoardItem[]
}

export type Board = { id: string; name: string; shared: boolean; definition: BoardDefinition; owner_name: string; mine: boolean; updated_at: string }
export type BoardIn = { name: string; shared: boolean; definition: BoardDefinition }

const base = (orgId: string) => `/orgs/${orgId}/statistics`

export const statisticsApi = {
  sets: (orgId: string) => api<SetChoice[]>(`${base(orgId)}/sets`),
  dashboard: (orgId: string, set: EvaluationSet, level: Level, personId?: string) =>
    api<Dashboard>(`${base(orgId)}/dashboard`, { method: "POST", body: { ...set, level, person_id: personId ?? null } }),
  analyze: (orgId: string, set: EvaluationSet, level: Level, source: AnalysisSource) => source.kind === "periods"
    ? api<Analysis>(`${base(orgId)}/compare`, { method: "POST", body: { ...set, level, measure: source.x, other_period_id: source.other_period_id, other_form_ref: source.other_form_ref } })
    : source.kind === "multivariate"
      ? api<Analysis>(`${base(orgId)}/multivariate`, { method: "POST", body: { ...set, method: source.x, outcome: source.y, variables: source.variables, clusters: source.clusters ?? null, impute: source.impute ?? false } })
      : api<Analysis>(`${base(orgId)}/analyze`, { method: "POST", body: { ...set, kind: source.kind, x: source.x, y: source.y } }),
  /** Tells the server a report was downloaded (the browser makes the file), for the audit log */
  reportDownloaded: (orgId: string, set: EvaluationSet, level: Level, format: "pdf" | "excel", sections: string[], analyses: number) =>
    api<null>(`${base(orgId)}/report`, { method: "POST", body: { ...set, level, format, sections, analyses } }),
  /** The rows behind the statistics; kept in the audit log */
  dataset: (orgId: string, set: EvaluationSet) => api<DatasetOut>(`${base(orgId)}/dataset`, { method: "POST", body: set }),
  boards: {
    list: (orgId: string) => api<Board[]>(`${base(orgId)}/boards`),
    create: (orgId: string, board: BoardIn) => api<Board>(`${base(orgId)}/boards`, { method: "POST", body: board }),
    update: (orgId: string, id: string, board: BoardIn) => api<Board>(`${base(orgId)}/boards/${id}`, { method: "PUT", body: board }),
    remove: (orgId: string, id: string) => api<null>(`${base(orgId)}/boards/${id}`, { method: "DELETE" }),
  },
}

/** 12.345 → "12.3"; whole numbers stay whole */
export const fmt = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined ? "—" : Number.isInteger(value) ? String(value) : value.toFixed(digits)

export const pText = (p: number | null | undefined) => (p === null || p === undefined ? "—" : p < 0.001 ? "< 0.001" : p.toFixed(3))
