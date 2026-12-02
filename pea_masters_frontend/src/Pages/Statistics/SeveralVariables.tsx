/** Statistics → Analyse → Several variables: the form, and how each method's result is shown */
import { Bars, QQPlot, Scatter } from "@/components/charts/Charts"
import { Diverging, Estimates, Interaction, PairPlots, PeopleMap } from "@/components/charts/SeveralCharts"
import { SeriesBars } from "@/components/charts/MoreCharts"
import type { Plot } from "@/lib/plots"
import { fmt, pText, type SeveralResult, type Variable } from "@/lib/statistics"
import { METHODS, offered, plainVariables, type Method, type SeveralChoice } from "@/lib/several"

export function SeveralForm({ choice, variables, onChange }: { choice: SeveralChoice; variables: Variable[]; onChange: (choice: SeveralChoice) => void }) {
  const list = offered(choice, variables)
  const ticked = plainVariables(choice, variables)
  const most = choice.method === "anova" ? 2 : 12
  const groups = [...new Set(list.map(v => v.group))]
  const explains = choice.method === "regression" || choice.method === "anova"
  return (
    <div className="stats-methods">
      <div className="stats-set-fields">
        <div className="form-field">
          <label htmlFor="stats-method">Method</label>
          <select id="stats-method" className="form-control" aria-describedby="stats-method-hint" value={choice.method} onChange={event => onChange({ ...choice, method: event.target.value as Method })}>
            {METHODS.map(m => <option key={m.value} value={m.value}>{m.title}</option>)}
          </select>
          <p id="stats-method-hint" className="field-hint">{METHODS.find(m => m.value === choice.method)?.hint}.</p>
        </div>
        {explains && (
          <div className="form-field">
            <label htmlFor="stats-outcome">Number to explain</label>
            <select id="stats-outcome" className="form-control" value={choice.outcome} onChange={event => onChange({ ...choice, outcome: event.target.value })}>
              {variables.filter(v => v.kind === "number").map(v => <option key={v.key} value={v.key}>{v.label}</option>)}
            </select>
          </div>
        )}
        {choice.method === "clusters" && (
          <div className="form-field">
            <label htmlFor="stats-clusters">Number of groups</label>
            <select id="stats-clusters" className="form-control" value={choice.clusters ?? ""} onChange={event => onChange({ ...choice, clusters: event.target.value ? Number(event.target.value) : null })}>
              <option value="">The number that fits best</option>
              {[2, 3, 4, 5, 6].map(k => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
        )}
      </div>
      <fieldset className="stats-checks">
        <legend>{choice.method === "regression" ? "Explain it with" : choice.method === "anova" ? "The two categories" : "Variables"} ({ticked.length} chosen, up to {most})</legend>
        {groups.map(group => (
          <div key={group}>
            <p className="stats-checks-group">{group}</p>
            <div className="stats-check-grid">
              {list.filter(v => v.group === group).map(v => (
                <label key={v.key} className="stats-include">
                  <input type="checkbox" checked={ticked.includes(v.key)} disabled={!ticked.includes(v.key) && ticked.length >= most}
                    onChange={event => onChange({ ...choice, variables: event.target.checked ? [...ticked, v.key] : ticked.filter(k => k !== v.key) })} />
                  <span>{v.label}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
      {choice.method !== "anova" && (
        <label className="stats-include">
          <input type="checkbox" checked={choice.impute} onChange={event => onChange({ ...choice, impute: event.target.checked })} />
          <span>Fill missing numbers with the median, instead of leaving those people out</span>
        </label>
      )}
    </div>
  )
}

function Table({ label, head, rows }: { label: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="data-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="data-table stats-table">
        <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}</tr>)}</tbody>
      </table>
    </div>
  )
}

const num = (v: number | null, digits = 2) => fmt(v, digits)

export function SeveralView({ result: r, plot }: { result: SeveralResult; plot: Plot }) {
  return (
    <>
      <p className="stats-verdict">{r.verdict}</p>
      <Result r={r} plot={plot} />
      <p className="stats-muted">{r.n} people.{r.left_out ? ` ${r.left_out} left out because a value is missing.` : ""}{r.filled ? ` ${r.filled} missing ${r.filled === 1 ? "value was" : "values were"} filled with the median.` : ""}</p>
      {r.warnings.length > 0 && <ul className="stats-warnings">{r.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
    </>
  )
}

function Result({ r, plot }: { r: SeveralResult; plot: Plot }) {
  switch (r.kind) {
    case "multi-correlation":
      return <>
        {plot === "pairs"
          ? <PairPlots variables={r.variables} points={r.points} />
          : <Diverging label="Correlation matrix (Spearman ρ)" rows={r.variables} columns={r.variables} values={r.matrix} limit={1} low="−1: opposite" high="+1: together" />}
        <Table label="Every pair" head={["Pair", "Spearman rho", "Pearson r", "p (corrected)"]} rows={r.pairs.map(p => [`${p.a} and ${p.b}`, num(p.rho), num(p.pearson), pText(p.p)])} />
      </>
    case "multi-regression":
      return <>
        {plot === "residuals" ? <Scatter points={r.residuals} line={{ slope: 0, intercept: 0 }} xLabel={`${r.outcome}: expected`} yLabel="Error (real minus expected)" label="Errors against expected values" />
          : plot === "qq" ? <QQPlot points={r.qq} label="Q–Q plot of the errors against a normal distribution" />
            : <Estimates label={`Standardized estimates for ${r.outcome}`} items={r.coefficients.map(c => {
              // The range, on the standardized scale: comparable between variables with different units
              const scale = c.b ? c.beta / c.b : 0
              return { label: c.label, value: c.beta, low: c.low * scale, high: c.high * scale, clear: c.p < 0.05 }
            })} />}
        <Table label="Estimates" head={["Variable", "Estimate", "From – to (95%)", "Standardized", "p", "Overlap (VIF)"]}
          rows={[["Intercept", num(r.intercept), "", "", "", ""], ...r.coefficients.map(c => [c.label, num(c.b), `${num(c.low)} – ${num(c.high)}`, num(c.beta), pText(c.p), num(c.vif, 1)])]} />
        {r.references.length > 0 && <p className="stats-muted">{r.references.join(". ")}.</p>}
        <p>Explains {num(100 * r.r2, 0)}% of the differences (adjusted {num(100 * r.r2_adjusted, 0)}%{r.r2_predicted === null ? "" : `; for people it hasn't seen, ${num(Math.max(0, 100 * r.r2_predicted), 0)}%`}).</p>
        {r.influential.length > 0 && <Table label="People with a big effect on the result" head={["Person with a big effect on the result", "Cook's distance", "Explained without them"]} rows={r.influential.map(i => [i.name, num(i.cook), i.r2_without === null ? "—" : `${num(100 * i.r2_without, 0)}%`])} />}
      </>
    case "multi-anova": {
      const at = (a: string, b: string) => r.cells.find(c => c.a === a && c.b === b)
      return <>
        {plot === "grouped"
          ? <SeriesBars mode="grouped" columnsLabel={r.factors[1]} label="People in each combination" caption="How many people are in each combination." data={{ rows: r.rows, columns: r.columns, counts: r.rows.map(a => r.columns.map(b => at(a, b)?.n ?? 0)) }} />
          : <Interaction rows={r.rows} columns={r.columns} rowsLabel={r.factors[0]} columnsLabel={r.factors[1]} yLabel={r.outcome} mean={(a, b) => at(a, b)?.mean ?? null} />}
        <Table label="Effects" head={["Effect", "Sum of squares", "df", "F", "p", "Partial eta²"]} rows={r.effects.map(e => [e.label, num(e.ss, 1), e.df, num(e.f), pText(e.p), num(e.eta)])} />
        <Table label="Averages" head={[`Average (people): ${r.factors[0]}`, ...r.columns]} rows={r.rows.map(a => [a, ...r.columns.map(b => { const c = at(a, b); return c ? `${num(c.mean, 1)} (${c.n})` : "—" })])} />
      </>
    }
    case "multi-pca": {
      const names = r.share.map((share, i) => `Pattern ${i + 1} (${fmt(share, 0)}%)`)
      const faculties = [...new Set(r.points.map(p => p.faculty))].sort()
      const colour = faculties.length > 1 && faculties.length <= 6
      return <>
        {plot === "scree" ? <Bars label="Share of the differences in each pattern" valueLabel="Share of the differences (%)" percent bars={r.share.map((share, i) => ({ label: `Pattern ${i + 1}`, value: share }))} />
          : plot === "loadings" ? <Diverging label="What each pattern is made of" rows={r.variables} columns={names} values={r.loadings} limit={1} low="−1: goes the other way" high="+1: goes the same way" />
            : <PeopleMap label="Map of people on the two main patterns" xLabel={names[0]} yLabel={names[1] ?? ""} points={r.points.map(p => ({ ...p, group: colour ? p.faculty : "" }))} groups={colour ? faculties : []}
              arrows={r.variables.map((v, i) => ({ label: v, x: r.loadings[i][0], y: r.loadings[i][1] ?? 0 }))} />}
        <Table label="Patterns" head={["Variable", ...names]} rows={r.variables.map((v, i) => [v, ...r.loadings[i].map(l => num(l))])} />
        <p className="stats-muted">People close together have similar numbers. An arrow points to where a variable is high. Every variable counts equally, whatever its scale.</p>
      </>
    }
    default:
      return <>
        {plot === "profiles"
          ? <Diverging label="Profile of each group" rows={r.variables} columns={r.groups.map(g => `${g.label} (${g.n})`)} values={r.variables.map((_, i) => r.groups.map(g => g.z[i]))} limit={2} low="Far below average" high="Far above average" />
          : <PeopleMap label="Map of the groups" xLabel={`Pattern 1 (${fmt(r.share[0], 0)}%)`} yLabel={`Pattern 2 (${fmt(r.share[1], 0)}%)`} points={r.points} groups={r.groups.map(g => g.label)} />}
        <Table label="Average of each group" head={["Average", ...r.groups.map(g => `${g.label} (${g.n})`)]} rows={r.variables.map((v, i) => [v, ...r.groups.map(g => num(g.means[i], 1))])} />
        <Table label="Who is in each group" head={["Group", "Mostly from", "People"]} rows={r.groups.map(g => [g.label, g.departments.map(([d, n]) => `${d} (${n})`).join(", "), g.people.join(", ")])} />
        {r.tried.length > 1 && <p className="stats-muted">How well each number of groups separates people: {r.tried.map(t => `${t.k} groups ${num(t.silhouette)}`).join("; ")}.</p>}
      </>
  }
}
