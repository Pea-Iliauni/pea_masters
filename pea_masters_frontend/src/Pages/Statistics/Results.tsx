/** How an analysis is shown: its plot, its figures and its verdict */
import { Bars, BoxPlots, Heatmap, Histogram, QQPlot, Scatter } from "@/components/charts/Charts"
import { ChangeBars, LineChart, SeriesBars, SlopeChart, Strip, Violin } from "@/components/charts/MoreCharts"
import { countsByBands, countsByGroup, cumulativeOf, groupOf, groupsByBand, meanLine, PLOT_LABELS, type Plot } from "@/lib/plots"
import { fmt, pText, type Analysis, type Comparison, type Crosstab, type Frequencies, type PeriodComparison, type Univariate } from "@/lib/statistics"
import { Kpi, TableWrap, TestsTable, UnivariateSummary, Warnings } from "./Sections"
import { SeveralView } from "./SeveralVariables"

export function ComparisonView({ result, valueLabel, minimum, plot, by = "group" }: { result: Comparison; valueLabel: string; minimum?: number | null; plot: Plot; by?: string }) {
  return (
    <>
      {result.verdict && <p className="stats-verdict">{result.verdict}</p>}
      {result.groups.length > 0 && (plot === "box"
        ? <BoxPlots groups={result.groups} xLabel={valueLabel} minimum={minimum} label={`Box plots of ${valueLabel.toLowerCase()} by ${by.toLowerCase()}`} />
        : <GroupPlot groups={result.groups} plot={plot} valueLabel={valueLabel} by={by} />)}
      <TableWrap label="Groups compared">
        <table className="data-table stats-table">
          <thead><tr><th scope="col">Group</th><th scope="col">n</th><th scope="col">Mean</th><th scope="col">Median</th><th scope="col">SD</th></tr></thead>
          <tbody>{result.groups.map(g => <tr key={g.label}><th scope="row">{g.label}</th><td>{g.n}</td><td>{fmt(g.mean)}</td><td>{fmt(g.median)}</td><td>{fmt(g.sd)}</td></tr>)}</tbody>
        </table>
      </TableWrap>
      <TestsTable tests={result.tests} effect={result.effect} />
      <Warnings items={result.warnings} />
    </>
  )
}

/** Plots of one number in several groups; "banded" when the groups are bands of another number */
function GroupPlot({ groups, plot, valueLabel, by, banded }: { groups: { label: string; n: number; values: number[]; mean: number; median: number; box: Comparison["groups"][number]["box"] }[]; plot: Plot; valueLabel: string; by: string; banded?: boolean }) {
  const named = `${valueLabel} by ${by}`
  if (plot === "violin") return <Violin groups={groups} xLabel={valueLabel} label={`Violin plot of ${named}`} />
  if (plot === "strip") return <Strip groups={groups} xLabel={valueLabel} label={`Dots of ${named}, one per person`} />
  if (plot === "means" || plot === "medians") {
    const what = plot === "means" ? "Mean" : "Median"
    return <Bars label={`${what} of ${named}`} valueLabel={`${what}: ${valueLabel}`} bars={groups.map(g => ({ label: `${g.label} (${g.n})`, value: plot === "means" ? g.mean : g.median }))} />
  }
  if (plot === "heatmap" || plot === "stacked" || plot === "shares") {
    const data = countsByGroup(groups)
    return <>
      {plot === "heatmap" ? <Heatmap {...data} label={`Heat map of ${named}`} /> : <SeriesBars data={data} mode={plot} columnsLabel={valueLabel} label={`Bars of ${named}`} />}
      <p className="stats-muted">Values of {valueLabel} are put into bands, lowest first.</p>
    </>
  }
  return <BoxPlots groups={groups} xLabel={valueLabel} label={`Box plots of ${named}${banded ? " (in bands)" : ""}`} />
}

/** Two numbers. Apart from the scatter plot and the line, the first is cut into bands, like a category. */
function PairPlot({ analysis: c, plot }: { analysis: Extract<Analysis, { kind: "number-number" }>; plot: Plot }) {
  const x = c.x_label, y = c.y_label ?? ""
  if (plot === "scatter" || !PLOT_LABELS[plot]) return <Scatter points={c.points} line={c.line} xLabel={x} yLabel={y} label={`Scatter plot of ${x} against ${y}`} />
  if (plot === "line") return <LineChart points={meanLine(c.points)} dots xLabel={x} yLabel={y} label={`Line chart of ${y} by ${x}`} caption="People with the same first value are averaged." />
  return <>
    {plot === "heatmap" ? <Heatmap {...countsByBands(c.points)} label={`Heat map of ${x} and ${y}`} /> : <GroupPlot groups={groupsByBand(c.points)} plot={plot} valueLabel={y} by={x} banded />}
    <p className="stats-muted">{plot === "heatmap" ? `Rows: ${x}. Columns: ${y}.` : `Rows: ${x}.`} Values are put into bands, lowest first.</p>
  </>
}

/** The same people in two periods */
function PeriodsResult({ result: c, plot, personId }: { result: PeriodComparison & Analysis; plot: Plot; personId?: string }) {
  const [before, now] = [c.before.name, c.now.name]
  const person = personId ? c.people.find(p => p.id === personId) : undefined
  return (
    <>
      <p className="stats-verdict">{c.verdict}</p>
      <div className="stats-kpis">
        <Kpi label="People in both periods" value={String(c.both)} note={`${c.only_before} only before, ${c.only_now} only now`} />
        <Kpi label="Rose" value={String(c.rose)} /><Kpi label="Fell" value={String(c.fell)} /><Kpi label="Same" value={String(c.same)} />
        {c.meets && <Kpi label="Meet the total minimum" value={`${fmt(c.meets.before, 0)}% → ${fmt(c.meets.now, 0)}%`} note={`${c.meets.gained} newly do, ${c.meets.lost} no longer do${c.meets.p === null ? "" : ` (p ${c.meets.p < 0.001 ? "" : "= "}${pText(c.meets.p)})`}`} />}
      </div>
      {personId && <p>{person ? <><strong>{person.name}</strong>: {fmt(person.before)} before, {fmt(person.now)} now ({person.change > 0 ? "+" : ""}{fmt(person.change)}).</> : "The chosen person doesn't have this value in both periods."}</p>}
      {c.people.length > 0 && (plot === "box"
        ? <BoxPlots groups={c.boxes} xLabel={c.x_label} label={`Box plots of ${c.x_label} in both periods, the same people`} />
        : plot === "change" ? <ChangeBars people={c.people} before={before} now={now} xLabel={`Change in ${c.x_label}`} label={`Change in ${c.x_label} per person`} />
          : <SlopeChart people={c.people} before={before} now={now} yLabel={c.x_label} label={`${c.x_label} of each person in both periods`} />)}
      {c.groups.length > 0 && (
        <TableWrap label={`Change by ${c.by}`}>
          <table className="data-table stats-table">
            <thead><tr><th scope="col">{c.by === "faculty" ? "Faculty" : "Department"}</th><th scope="col">People</th><th scope="col">Median before</th><th scope="col">Median now</th><th scope="col">Average change</th></tr></thead>
            <tbody>{c.groups.map(g => <tr key={g.label}><th scope="row">{g.label}</th><td>{g.n}</td><td>{fmt(g.before)}</td><td>{fmt(g.now)}</td><td>{g.change > 0 ? "+" : ""}{fmt(g.change)}</td></tr>)}</tbody>
          </table>
        </TableWrap>
      )}
      {c.tests.length > 0 && <TestsTable tests={c.tests} effect={c.effect ?? undefined} />}
      <TableWrap label="Every value in both periods">
        <table className="data-table stats-table">
          <caption className="stats-caption">Every value: medians of the people in both periods, then of everyone in each</caption>
          <thead><tr><th scope="col">Value</th><th scope="col">People</th><th scope="col">Before</th><th scope="col">Now</th><th scope="col">Average change</th><th scope="col">p (corrected)</th><th scope="col">Everyone before</th><th scope="col">Everyone now</th></tr></thead>
          <tbody>{c.measures.map(m => <tr key={m.key}><th scope="row">{m.label}</th><td>{m.n}</td><td>{fmt(m.before)}</td><td>{fmt(m.now)}</td><td>{(m.change ?? 0) > 0 ? "+" : ""}{fmt(m.change)}</td><td>{pText(m.p_corrected)}</td><td>{fmt(m.all_before)} ({m.all_before_n})</td><td>{fmt(m.all_now)} ({m.all_now_n})</td></tr>)}</tbody>
        </table>
      </TableWrap>
      <p className="stats-muted">Only people with a value in both periods are tested. With this many values, some would look changed by luck, so the p values in this table are corrected for that.</p>
      <Warnings items={c.warnings} />
    </>
  )
}

export function AnalysisResult({ analysis, plot, personId }: { analysis: Analysis; plot: Plot; personId?: string }) {
  switch (analysis.kind) {
    case "multi-correlation": case "multi-regression": case "multi-anova": case "multi-pca": case "multi-clusters":
      return <SeveralView result={analysis} plot={plot} />
  }
  if (analysis.kind === "periods") return <PeriodsResult result={analysis} plot={plot} personId={personId} />
  if (analysis.kind === "univariate-number") {
    const u = analysis as Univariate & Analysis
    if (!u.n) return <><p className="stats-muted">No values to describe.</p><Warnings items={u.warnings} /></>
    const values = (u.points ?? []).map(p => p.value)
    return (
      <div className="stats-split">
        {plot === "histogram" && u.histogram && <Histogram bins={u.histogram} density={u.density} xLabel={u.x_label} label={`Histogram of ${u.x_label}`} />}
        {plot === "box" && u.box && <BoxPlots groups={[{ label: "Everyone", n: u.n, box: u.box }]} xLabel={u.x_label} label={`Box plot of ${u.x_label}`} />}
        {plot === "qq" && (u.qq ? <QQPlot points={u.qq} label={`Q–Q plot of ${u.x_label} against a normal distribution`} /> : <p className="stats-muted">At least 3 different values are needed for a Q–Q plot.</p>)}
        {["violin", "strip"].includes(plot) && <GroupPlot groups={[groupOf("Everyone", values)]} plot={plot} valueLabel={u.x_label} by="everyone" />}
        {plot === "density" && (u.density ? <LineChart points={u.density} area showY={false} xLabel={u.x_label} yLabel="Density" label={`Density curve of ${u.x_label}`} caption="Higher means more people have about that value." /> : <p className="stats-muted">At least 3 different values are needed for a density curve.</p>)}
        {plot === "cumulative" && <LineChart points={cumulativeOf(values)} steps xLabel={u.x_label} yLabel="People with this or less (%)" label={`Cumulative curve of ${u.x_label}`} />}
        <UnivariateSummary result={u} />
      </div>
    )
  }
  if (analysis.kind === "univariate-category") {
    const f = analysis as Frequencies & Analysis
    return (
      <>
        {plot === "shares"
          ? <SeriesBars mode="shares" columnsLabel={f.x_label} label={`${f.x_label}: share of people per category`} data={{ rows: ["Everyone"], columns: f.bars.map(b => b.label), counts: [f.bars.map(b => b.count)] }} />
          : <Bars label={`${f.x_label}: people per category`} valueLabel="People" bars={f.bars.map(b => ({ label: b.label, value: b.count, note: `(${fmt(b.percent, 0)}%)` }))} />}
        <p className="stats-muted">{f.n} people, {f.categories} categories{f.mode ? `; most common: ${f.mode}` : ""}{f.missing ? `; ${f.missing} without a value` : ""}.{f.rare.length ? ` Rare (fewer than 5): ${f.rare.join(", ")}.` : ""}</p>
      </>
    )
  }
  if (analysis.kind === "number-number") {
    const c = analysis
    return (
      <>
        {c.verdict && <p className="stats-verdict">{c.verdict}</p>}
        {c.points.length > 0 && <PairPlot analysis={c} plot={plot} />}
        {c.pearson && (
          <table className="data-table stats-table stats-tests">
            <thead><tr><th scope="col">Measure</th><th scope="col">Value</th><th scope="col">p</th></tr></thead>
            <tbody>
              <tr><th scope="row">Spearman ρ (ranks: any steady trend)</th><td>{fmt(c.spearman?.rho, 3)}</td><td>{pText(c.spearman?.p)}</td></tr>
              <tr><th scope="row">Pearson r (straight-line)</th><td>{fmt(c.pearson.r, 3)}</td><td>{pText(c.pearson.p)}</td></tr>
              <tr><th scope="row">Kendall τ</th><td>{fmt(c.kendall?.tau, 3)}</td><td>{pText(c.kendall?.p)}</td></tr>
              {c.line && <tr><th scope="row">Trend line</th><td colSpan={2}>y = {fmt(c.line.slope, 3)}·x + {fmt(c.line.intercept, 2)} (R² {fmt(c.line.r2, 3)})</td></tr>}
            </tbody>
          </table>
        )}
        <p className="stats-muted">{c.n} people with both values.</p>
        <Warnings items={c.warnings} />
      </>
    )
  }
  if (analysis.kind === "category-number") {
    // The number is whichever of the two isn't the grouping
    const [valueLabel, by] = analysis.value === analysis.x ? [analysis.x_label, analysis.y_label ?? ""] : [analysis.y_label ?? "", analysis.x_label]
    return <ComparisonView result={analysis} valueLabel={valueLabel} by={by} plot={plot} />
  }
  const t = analysis as Crosstab & Analysis
  return (
    <>
      {t.verdict && <p className="stats-verdict">{t.verdict}</p>}
      {t.rows.length > 0 && (plot === "grouped" || plot === "stacked" || plot === "shares"
        ? <SeriesBars data={t} mode={plot} columnsLabel={t.y_label ?? ""} label={`People by ${t.x_label} and ${t.y_label}`} />
        : <Heatmap rows={t.rows} columns={t.columns} counts={t.counts} label={`People by ${t.x_label} and ${t.y_label}`} />)}
      {t.row_percent && (
        <TableWrap label="Share of each row">
          <table className="data-table stats-table">
            <caption className="stats-caption">Share of each row (%)</caption>
            <thead><tr><th scope="col">{t.x_label}</th>{t.columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>{t.rows.map((r, i) => <tr key={r}><th scope="row">{r}</th>{t.row_percent![i].map((p, j) => <td key={j}>{fmt(p, 0)}% ({t.counts[i][j]})</td>)}</tr>)}</tbody>
          </table>
        </TableWrap>
      )}
      <TestsTable tests={t.tests} effect={t.effect} />
      <Warnings items={t.warnings} />
    </>
  )
}
