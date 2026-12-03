/** The sections of the overview, and the pieces results are made of */
import { Minus, Plus } from "lucide-react"
import { Bars, Histogram } from "@/components/charts/Charts"
import { Button } from "@/components/ui/button"
import { useT } from "@/lib/i18n"
import { fmt, pText, type Comparison, type Dashboard, type Univariate } from "@/lib/statistics"
import { SECTION_TITLES } from "@/lib/statistics-report"
import { InWords } from "./InGeorgian"
import { ComparisonView } from "./Results"
import { useWords } from "./words"

/** A table that may scroll sideways: focusable and named, so it can be scrolled from the keyboard */
export function TableWrap({ children, label = "Table" }: { children: React.ReactNode; label?: string }) {
  return <div className="data-table-wrap" tabIndex={0} role="region" aria-label={label}>{children}</div>
}

const WIDE = new Set(["figures", "distribution", "groups", "items", "person", "person-chart"])

/** One section of the overview: the same on screen (with its "Include in report" box) and in the printed report */
export function Section({ id, board, levelName, report, bare }: {
  id: string; board: Dashboard; levelName: string
  report?: { included: boolean; onToggle: () => void }
  /** Just what's in it: a report's block has its own frame and title */
  bare?: boolean
}) {
  const t = useT()
  const g = useWords()
  const scoreLabel = board.score_key === "final_score" ? "Final score" : "Score (approved entries)"
  const heading = `${id}-heading`
  const k = board.kpis
  const d = board.distribution
  const p = board.person
  const title = id === "distribution" ? `${scoreLabel}: distribution` : id === "groups" ? `By ${board.groups?.by}`
    : id === "person" ? (p?.name ?? "Person") : id === "items" ? "Items: what people enter, and what gets rejected" : SECTION_TITLES[id]
  const content = (
    <>
      {id === "figures" && (
        <div className="stats-kpis">
          <Kpi label="People" value={String(k.people)} note={levelName} />
          <Kpi label="Submitted" value={String(k.submitted)} note={k.people ? `${fmt((100 * k.submitted) / k.people, 0)}%` : undefined} />
          <Kpi label="Approved" value={String(k.approved)} />
          <Kpi label="Median score" value={fmt(k.median_score)} note={board.total_minimum !== null ? `minimum ${fmt(board.total_minimum)}` : undefined} />
          <Kpi label="Meet the total minimum" value={k.meets_minimum === null ? "—" : `${fmt(k.meets_minimum, 0)}%`} note="of submitted forms" />
        </div>
      )}
      {id === "distribution" && (d.n === 0 ? <p className="stats-muted">No submitted forms in this set yet.</p> : (
        <div className="stats-split">
          {d.histogram && <Histogram bins={d.histogram} density={d.density} minimum={board.total_minimum} xLabel={scoreLabel}
            label={`Histogram of ${scoreLabel.toLowerCase()} for ${d.n} people: median ${fmt(d.median)}, mean ${fmt(d.mean)}`} />}
          <UnivariateSummary result={d} />
        </div>
      ))}
      {id === "groups" && board.groups && <ComparisonView result={board.groups} valueLabel={scoreLabel} minimum={board.total_minimum} plot="box" />}
      {id === "parts" && <>
        <Bars label="Median points in each part, with each part's minimum" valueLabel="Median points (approved)"
          bars={board.parts.map(part => ({ label: part.label, value: part.median, marker: part.min, note: part.meets !== null ? `· ${fmt(part.meets, 0)}% meet` : "" }))} />
        <p className="stats-muted">The dashed line is the part's minimum; the share shown is how many meet it.</p>
      </>}
      {id === "statuses" && <Bars label="Forms by status" valueLabel="People" bars={board.statuses.bars.map(b => ({ label: b.label, value: b.count }))} />}
      {id === "items" && <>
        <TableWrap label="Items: entries, approvals and rejections">
          <table className="data-table stats-table">
            <thead><tr><th scope="col">Item</th><th scope="col">Entries</th><th scope="col">Approved</th><th scope="col">Rejected</th><th scope="col">Rejection rate</th></tr></thead>
            <tbody>{board.items.map(i => <tr key={i.id}><th scope="row">{i.label}</th><td>{i.entries}</td><td>{i.approved}</td><td>{i.rejected}</td><td>{i.rejection_rate === null ? "—" : `${fmt(i.rejection_rate, 0)}%`}</td></tr>)}</tbody>
          </table>
        </TableWrap>
        <p className="stats-muted">A high rejection rate can mean an item is unclear on the form.</p>
      </>}
      {id === "person" && p && <>
        <p className="stats-muted">{p.department} · {p.status} · {p.entries.entries ?? 0} entries, {p.entries.approved ?? 0} approved, {p.entries.rejected ?? 0} rejected</p>
        <TableWrap label="Scores compared with the department and everyone">
          <table className="data-table stats-table">
            <thead><tr><th scope="col"></th><th scope="col">{p.name.split(" ")[0]}</th><th scope="col">Minimum</th><th scope="col">Department median</th><th scope="col">Percentile in department</th><th scope="col">Median (everyone)</th><th scope="col">Percentile (everyone)</th></tr></thead>
            <tbody>{p.compare.map(c => <tr key={c.key}><th scope="row">{c.label}</th><td>{fmt(c.value)}</td><td>{fmt(c.minimum)}</td><td>{fmt(c.department_median)}</td><td>{c.department_percentile === null ? "—" : `${fmt(c.department_percentile, 0)}%`}</td><td>{fmt(c.median)}</td><td>{c.percentile === null ? "—" : `${fmt(c.percentile, 0)}%`}</td></tr>)}</tbody>
          </table>
        </TableWrap>
        <p className="stats-muted">Percentile: the share of people with this value or less. The department has {p.department_size} {p.department_size === 1 ? "person" : "people"} in this set{p.department_size < 5 ? ", too few for percentiles to mean much" : ""}.</p>
      </>}
      {id === "person-chart" && p && <>
        <Bars label={`${p.name}'s scores, with the department median marked`} valueLabel="Points"
          bars={p.compare.filter(c => c.key !== "final_score" || c.value !== null).map(c => ({ label: c.label, value: c.value, marker: c.department_median }))} />
        <p className="stats-muted">The dashed line on each bar is the department median.</p>
      </>}
    </>
  )
  if (bare) return content
  const named = g(title)
  return (
    <section className={`dashboard-card stats-section${WIDE.has(id) ? " stats-wide" : ""}`} aria-labelledby={heading}>
      <div className="stats-section-head">
        <h2 id={heading} className="stats-card-title">{named}</h2>
        {report && (
          <Button variant="outline" size="sm" aria-label={t(report.included ? "Remove from report: {title}" : "Add to report: {title}", { title: named })} onClick={report.onToggle}>
            {report.included ? <><Minus />{t("Remove from report")}</> : <><Plus />{t("Add to report")}</>}
          </Button>
        )}
      </div>
      <InWords>{content}</InWords>
    </section>
  )
}

export function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="stats-kpi"><p className="stats-kpi-label">{label}</p><p className="stats-kpi-value">{value}</p>{note && <small>{note}</small>}</div>
}

export function Warnings({ items }: { items?: string[] }) {
  return items?.length ? <ul className="stats-warnings">{items.map(w => <li key={w}>{w}</li>)}</ul> : null
}

export function UnivariateSummary({ result }: { result: Univariate }) {
  const rows: [string, string][] = [
    ["People (n)", String(result.n)], ["Missing", String(result.missing)], ["Mean", fmt(result.mean)], ["Median", fmt(result.median)],
    ["Mode", result.mode?.length ? result.mode.map(m => fmt(m)).join(", ") : "none repeats"], ["Standard deviation", fmt(result.sd)],
    ["Variance", fmt(result.variance)], ["Lowest – highest", `${fmt(result.min)} – ${fmt(result.max)}`], ["Range", fmt(result.range)],
    ["Q1 – Q3", `${fmt(result.q1)} – ${fmt(result.q3)}`], ["IQR", fmt(result.iqr)], ["Coefficient of variation", result.cv == null ? "—" : `${fmt(result.cv)}%`],
    ["Skewness", fmt(result.skewness, 2)], ["Kurtosis (excess)", fmt(result.kurtosis, 2)],
  ]
  return (
    <div className="stats-summary">
      <dl className="stats-dl">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {result.shape && <p>Shape: {result.shape}.</p>}
      {result.normality && <p>{result.normality.verdict}</p>}
      {result.outliers && result.outliers.length > 0 && (
        <p>Unusual values (flagged, not removed): {result.outliers.map(o => `${o.name} ${fmt(o.value)} (${o.rule})`).join("; ")}.</p>
      )}
      <Warnings items={result.warnings} />
    </div>
  )
}

export function TestsTable({ tests, effect }: { tests?: Comparison["tests"]; effect?: Comparison["effect"] }) {
  if (!tests) return null
  return (
    <table className="data-table stats-table stats-tests">
      <thead><tr><th scope="col">Test</th><th scope="col">Statistic</th><th scope="col">p</th><th scope="col">Used</th></tr></thead>
      <tbody>
        {tests.map(t => <tr key={t.name}><th scope="row">{t.name}{t.dof !== undefined ? ` (df ${t.dof})` : ""}</th><td>{fmt(t.statistic, 3)}</td><td>{pText(t.p)}</td><td>{t.used ? "Yes" : ""}</td></tr>)}
        {effect && <tr><th scope="row">{effect.name} (effect size)</th><td>{fmt(effect.value, 3)}</td><td colSpan={2}>{effect.size}</td></tr>}
      </tbody>
    </table>
  )
}
