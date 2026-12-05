/** One visual of a report, drawn with the people it's filtered to */
import { Bars, BoxPlots, Heatmap, Histogram, Scatter } from "@/components/charts/Charts"
import { SeriesBars, Strip, Violin } from "@/components/charts/MoreCharts"
import { bars, bins, categories, counts, groups, keep, measure, numbersOf, text, VISUALS, type Filter, type Measure, type Visual } from "@/lib/report-model"
import type { Plot } from "@/lib/plots"
import type { Shown } from "@/lib/report-excel"
import { useT } from "@/lib/i18n"
import { fmt, pText, type Level, type Row, type Variable } from "@/lib/statistics"
import { AnalysisResult } from "./Results"
import { Section } from "./Sections"
import { sectionsOf } from "./level-sections"

export function VisualView({ visual: v, rows, everyone, variables, measures, minimum, title, picked, onPick, answer, filters, level, levelName, personId }: {
  visual: Visual
  /** The people after every filter */
  rows: Row[]
  everyone: Row[]
  filters: Filter[]
  variables: Variable[]; measures: Measure[]
  /** The form's total minimum */
  minimum: number | null
  title: string
  picked: string[]
  /** Chooses a value of the visual's category; left out on paper */
  onPick?: (field: string, value: string) => void
  /** What the server worked out, for the kinds that need it */
  answer: Shown
  level: Level; levelName: string; personId: string
}) {
  const t = useT()
  const label = (key?: string | null) => variables.find(x => x.key === key)?.label ?? key ?? ""
  const own = v.measures.flatMap(id => measures.find(m => m.id === id) ?? [])
  const x = v.x ?? "", y = v.y ?? ""
  const { wells } = VISUALS[v.type]
  const pick = { picked, onPick: onPick && v.x ? (value: string) => onPick(x, value) : undefined }
  const nothing = <p className="stats-muted">Nobody to show here with these filters.</p>

  const known = (key?: string | null) => variables.some(item => item.key === key)
  if ((wells.x && !wells.xOptional && !known(v.x)) || (wells.xOptional && v.x && !known(v.x)) || (wells.y && !known(v.y))) {
    return <p className="stats-muted">Choose its fields in the Fields pane (this form may not have the ones it used).</p>
  }
  if (wells.measures && own.length === 0) return <p className="stats-muted">Choose a measure in the Fields pane.</p>
  const line = v.minimum && (y === "score" || y === "final_score" || y === "claimed") ? minimum : null

  switch (v.type) {
    case "text":
      return <p className="report-text" data-verbatim>{v.text || t("Write something in the Fields pane.")}</p>
    case "card":
      return <p className="report-card-value">{fmt(measure(own[0], rows))}{own[0].agg === "share" && measure(own[0], rows) !== null ? "%" : ""}</p>
    case "slicer": {
      // Every value there is under the report's own filters; choosing one mustn't hide the others
      const list = categories(keep(everyone, filters), x)
      return (
        <div className="report-slicer" role="group" aria-label={title}>
          {list.length === 0 && nothing}
          {onPick ? list.map(value => (
            <label key={value} className="stats-include"><input type="checkbox" checked={picked.includes(value)} onChange={() => onPick(x, value)} /><span>{value}</span></label>
          )) : <p>{picked.length ? picked.join(", ") : "All"}</p>}
        </div>
      )
    }
  }
  if (v.type === "section" || v.type === "analysis") {
    if (!answer) return <p className="stats-muted" role="status">Working it out…</p>
    if ("error" in answer) return <p className="stats-muted">{t(answer.error)}</p>
    if ("analysis" in answer) return <div className="report-result"><AnalysisResult analysis={answer.analysis} plot={(v.plot ?? "") as Plot} personId={personId} /></div>
    if (v.section && sectionsOf(answer.dashboard, level).includes(v.section)) return <div className="report-result"><Section bare id={v.section} board={answer.dashboard} levelName={levelName} /></div>
    return <p className="stats-muted">{v.section?.startsWith("person") ? "Choose the Person level and a person above to see this." : "There's nothing to show here at this level."}</p>
  }
  if (rows.length === 0) return nothing
  switch (v.type) {
    case "bar": {
      const list = bars(rows, x, own[0])
      return <Bars {...pick} label={title} valueLabel={own[0].name} percent={own[0].agg === "share"} bars={list} />
    }
    case "stacked":
      return <SeriesBars {...pick} data={counts(rows, x, y)} mode={v.mode} columnsLabel={label(y)} label={title} />
    case "heatmap":
      return <Heatmap {...pick} {...counts(rows, x, y)} label={title} />
    case "histogram": {
      const values = numbersOf(rows, y)
      return values.length ? <Histogram bins={bins(values)} minimum={line} xLabel={label(y)} label={title} /> : nothing
    }
    case "box": case "violin": case "strip": {
      const list = groups(rows, y, v.x)
      if (!list.length) return nothing
      if (v.type === "box") return <BoxPlots {...pick} groups={list} minimum={line} xLabel={label(y)} label={title} />
      return v.type === "violin" ? <Violin {...pick} groups={list} xLabel={label(y)} label={title} /> : <Strip {...pick} groups={list} xLabel={label(y)} label={title} />
    }
    case "scatter": {
      const points = rows.flatMap(r => (typeof r[x] === "number" && typeof r[y] === "number" ? [{ x: r[x], y: r[y], label: text(r.person) }] : []))
      return points.length ? <Scatter points={points} xLabel={label(x)} yLabel={label(y)} label={title} /> : nothing
    }
    case "table": {
      const list = categories(rows, x)
      const shown = list.slice(0, 200)
      return (
        <>
          <div className="data-table-wrap" tabIndex={0} role="region" aria-label={title}>
            <table className="data-table stats-table">
              <thead><tr><th scope="col">{label(x)}</th>{own.map(m => <th key={m.id} scope="col">{m.name}</th>)}</tr></thead>
              <tbody>{shown.map(value => {
                const mine = rows.filter(r => text(r[x]) === value)
                return <tr key={value} className={picked.length && !picked.includes(value) ? "chart-dimmed" : undefined}>
                  <th scope="row">{onPick ? <button type="button" className="text-action report-row-pick" aria-pressed={picked.includes(value)} onClick={() => onPick(x, value)}>{value}</button> : value}</th>
                  {own.map(m => <td key={m.id}>{fmt(measure(m, mine))}</td>)}
                </tr>
              })}</tbody>
            </table>
          </div>
          {list.length > shown.length && <p className="stats-muted">The first {shown.length} of {list.length}; the Excel download has them all.</p>}
        </>
      )
    }
    default: {
      if (v.x === v.y) return <p className="stats-muted">Choose two different variables.</p>
      const test = answer
      if (!test) return <p className="stats-muted" role="status">Working it out…</p>
      if ("error" in test) return <p className="stats-muted">{t(test.error)}</p>
      if (!("analysis" in test)) return null
      const a = test.analysis
      const tests = "tests" in a ? a.tests ?? [] : []
      return (
        <div className="report-test">
          {"verdict" in a && a.verdict && <p className="stats-verdict">{a.verdict}</p>}
          <p className="stats-muted">{"groups" in a ? `The question: is ${label(v.x).toLowerCase()} linked to a different ${label(v.y).toLowerCase()}? If not, differences are chance.` : "The question: are the two linked? If not, what you see is chance."} {a.n} people.</p>
          {tests.length > 0 && <ul className="stats-list">{tests.map(t => <li key={t.name}>{t.name}: p {pText(t.p)}{t.used ? " (used)" : ""}</li>)}</ul>}
          {a.warnings.length > 0 && <ul className="stats-warnings">{a.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
        </div>
      )
    }
  }
}
