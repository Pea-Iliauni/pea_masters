/** The editor's panes: Filters, Visuals and Fields (with the chosen visual's settings), and the measures someone makes */
import { useState } from "react"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { categories, newId, nudge, place, VISUALS, type Agg, type Filter, type Measure, type Page, type Visual, type VisualType } from "@/lib/report-model"
import { PLOT_LABELS, plotsOf } from "@/lib/plots"
import type { Row, Variable } from "@/lib/statistics"
import { ColourPicker } from "./ReportLook"

type Data = { rows: Row[]; variables: Variable[]; measures: Measure[] }

function Options({ variables }: { variables: Variable[] }) {
  return [...new Set(variables.map(v => v.group))].map(group => (
    <optgroup key={group} label={group}>{variables.filter(v => v.group === group).map(v => <option key={v.key} value={v.key}>{v.label}</option>)}</optgroup>
  ))
}

/** The filters of one scope: the report, a page or a visual */
export function FilterList({ name, filters, data, onChange }: { name: string; filters: Filter[]; data: Data; onChange: (filters: Filter[]) => void }) {
  const set = (i: number, filter: Filter) => onChange(filters.map((f, j) => (j === i ? filter : f)))
  const number = (value: string) => (value === "" ? null : Number(value))
  return (
    <div className="report-filters" role="group" aria-label={`Filters: ${name}`}>
      <p className="stats-checks-group">{name}</p>
      {filters.map((filter, i) => {
        const variable = data.variables.find(v => v.key === filter.field)
        const label = variable?.label ?? filter.field
        return (
          <details key={i} className="report-filter" open>
            <summary>{label}</summary>
            {filter.values ? (
              <div className="report-filter-values">{[...new Set([...categories(data.rows, filter.field), ...filter.values])].map(value => (
                <label key={value} className="stats-include">
                  <input type="checkbox" checked={filter.values!.includes(value)} onChange={event => set(i, { ...filter, values: event.target.checked ? [...filter.values!, value] : filter.values!.filter(v => v !== value) })} />
                  <span>{value}</span>
                </label>
              ))}</div>
            ) : (
              <div className="report-range">
                <input type="number" step="any" className="form-control" aria-label={`${label}: at least`} placeholder="From" value={filter.min ?? ""} onChange={event => set(i, { ...filter, min: number(event.target.value) })} />
                <input type="number" step="any" className="form-control" aria-label={`${label}: at most`} placeholder="To" value={filter.max ?? ""} onChange={event => set(i, { ...filter, max: number(event.target.value) })} />
              </div>
            )}
            <button type="button" className="text-action" aria-label={`Remove the ${label} filter from ${name.toLowerCase()}`} onClick={() => onChange(filters.filter((_, j) => j !== i))}>Remove</button>
          </details>
        )
      })}
      {filters.length < 10 && (
        <select className="form-control" aria-label={`Add a filter: ${name}`} value="" onChange={event => {
          const variable = data.variables.find(v => v.key === event.target.value)
          if (variable) onChange([...filters, variable.kind === "number" ? { field: variable.key, min: null, max: null } : { field: variable.key, values: categories(data.rows, variable.key) }])
        }}>
          <option value="">Add a filter…</option><Options variables={data.variables} />
        </select>
      )}
    </div>
  )
}

/** The kinds of visuals: each adds one to the page */
export function VisualsPane({ onAdd, full }: { onAdd: (type: VisualType) => void; full: boolean }) {
  return (
    <section className="report-pane" aria-labelledby="visuals-heading">
      <h2 id="visuals-heading" className="stats-card-title">Visuals</h2>
      <div className="report-visual-kinds">
        {(Object.keys(VISUALS) as VisualType[]).filter(type => type !== "section" && type !== "analysis").map(type => (
          <button key={type} type="button" className="report-kind" disabled={full} onClick={() => onAdd(type)}><Plus aria-hidden="true" />{VISUALS[type].label}</button>
        ))}
      </div>
      <p className="stats-muted">Sections and analyses come from the other tabs, with “Add to report”.</p>
      {full && <p className="stats-muted">A page holds 20 visuals. Add another page for more.</p>}
    </section>
  )
}

/** The chosen visual: its fields, title, look and place */
export function FieldsPane({ visual, page, data, onChange, onRemove, onPlace }: {
  visual: Visual | undefined; page: Page; data: Data
  onChange: (visual: Visual) => void; onRemove: () => void; onPlace: (visuals: Visual[]) => void
}) {
  if (!visual) {
    return <section className="report-pane" aria-labelledby="fields-heading"><h2 id="fields-heading" className="stats-card-title">Fields</h2><p className="stats-muted">Choose a visual on the page to change it.</p></section>
  }
  const { wells, xLabel, yLabel, label } = VISUALS[visual.type]
  const fits = (kind?: string) => data.variables.filter(v => kind === "any" || v.kind === kind)
  const at = (change: Partial<Pick<Visual, "left" | "top" | "width" | "height">>) => onPlace(place(page.visuals, visual.id, change))
  const drawsMinimum = ["histogram", "box"].includes(visual.type)
  return (
    <section className="report-pane" aria-labelledby="fields-heading">
      <h2 id="fields-heading" className="stats-card-title">Fields</h2>
      <p className="stats-checks-group">{label}</p>
      <div className="form-field">
        <label htmlFor="visual-title">Title</label>
        <input id="visual-title" className="form-control" maxLength={120} placeholder="Made from its fields" value={visual.title} onChange={event => onChange({ ...visual, title: event.target.value })} />
      </div>
      {wells.x && (
        <div className="form-field">
          <label htmlFor="visual-x">{xLabel}</label>
          <select id="visual-x" className="form-control" value={visual.x ?? ""} onChange={event => onChange({ ...visual, x: event.target.value || null })}>
            {wells.xOptional && <option value="">Everyone together</option>}<Options variables={fits(wells.x)} />
          </select>
        </div>
      )}
      {wells.y && (
        <div className="form-field">
          <label htmlFor="visual-y">{yLabel}</label>
          <select id="visual-y" className="form-control" value={visual.y ?? ""} onChange={event => onChange({ ...visual, y: event.target.value || null })}><Options variables={fits(wells.y)} /></select>
        </div>
      )}
      {wells.measures === "one" && (
        <div className="form-field">
          <label htmlFor="visual-measure">Measure</label>
          <select id="visual-measure" className="form-control" value={visual.measures[0] ?? ""} onChange={event => onChange({ ...visual, measures: [event.target.value] })}>
            {data.measures.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
      )}
      {wells.measures === "many" && (
        <fieldset className="stats-checks"><legend>Measures (up to 6)</legend>
          {data.measures.map(m => (
            <label key={m.id} className="stats-include">
              <input type="checkbox" checked={visual.measures.includes(m.id)} disabled={!visual.measures.includes(m.id) && visual.measures.length >= 6}
                onChange={event => onChange({ ...visual, measures: event.target.checked ? [...visual.measures, m.id] : visual.measures.filter(id => id !== m.id) })} /><span>{m.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {visual.type === "stacked" && (
        <div className="form-field">
          <label htmlFor="visual-mode">Bars</label>
          <select id="visual-mode" className="form-control" value={visual.mode} onChange={event => onChange({ ...visual, mode: event.target.value as Visual["mode"] })}>
            <option value="stacked">On top of each other</option><option value="grouped">Side by side</option><option value="shares">As shares (100%)</option>
          </select>
        </div>
      )}
      {drawsMinimum && <label className="stats-include"><input type="checkbox" checked={visual.minimum} onChange={event => onChange({ ...visual, minimum: event.target.checked })} /><span>Draw the form's minimum (on scores)</span></label>}
      {!["text", "card", "slicer", "table", "test", "stacked"].includes(visual.type) && <ColourPicker name="Colour of this block" value={visual.colour} none="same as the report" onChange={colour => onChange({ ...visual, colour })} />}
      {visual.type === "text" && (
        <div className="form-field">
          <label htmlFor="visual-text">Text</label>
          <textarea id="visual-text" className="form-control" rows={5} maxLength={4000} value={visual.text} onChange={event => onChange({ ...visual, text: event.target.value })} />
        </div>
      )}
      {visual.source && plotsOf(visual.source, data.variables).length > 1 && (
        <div className="form-field">
          <label htmlFor="visual-plot">Plot</label>
          <select id="visual-plot" className="form-control" value={visual.plot ?? ""} onChange={event => onChange({ ...visual, plot: event.target.value })}>{plotsOf(visual.source, data.variables).map(p => <option key={p} value={p}>{PLOT_LABELS[p]}</option>)}</select>
        </div>
      )}
      {visual.type !== "text" && visual.type !== "slicer" && (
        <div className="form-field">
          <label htmlFor="visual-note">Note</label>
          <textarea id="visual-note" className="form-control" rows={3} maxLength={2000} placeholder="What this shows, for whoever reads it" value={visual.note} onChange={event => onChange({ ...visual, note: event.target.value })} />
        </div>
      )}
      {visual.type !== "text" && <FilterList name="This visual" filters={visual.filters} data={data} onChange={filters => onChange({ ...visual, filters })} />}
      <div role="group" aria-label="Place and size">
        <p className="stats-checks-group">Place and size (or drag it)</p>
        <div className="report-nudge">
          {([["left", ArrowLeft], ["right", ArrowRight], ["up", ArrowUp], ["down", ArrowDown]] as const).map(([way, Icon]) => {
            const next = nudge(page.visuals, visual.id, way)
            return <Button key={way} variant="outline" size="icon-sm" aria-label={`Move ${way}`} disabled={!next} onClick={() => { if (next) onPlace(next) }}><Icon /></Button>
          })}
        </div>
        <div className="report-range">
          <label className="stats-checks-group">Width (of 12)<input type="number" min={2} max={12} className="form-control" value={visual.width} onChange={event => at({ width: Number(event.target.value) || 2 })} /></label>
          <label className="stats-checks-group">Height<input type="number" min={2} max={30} className="form-control" value={visual.height} onChange={event => at({ height: Number(event.target.value) || 2 })} /></label>
        </div>
      </div>
      <div><Button variant="outline" className="dashboard-button stats-delete" onClick={onRemove}><Trash2 />Remove visual</Button></div>
    </section>
  )
}

const AGGS: { value: Agg; label: string }[] = [
  { value: "count", label: "How many people" }, { value: "share", label: "Share of people (%)" }, { value: "mean", label: "Average" }, { value: "median", label: "Median" },
  { value: "sum", label: "Sum" }, { value: "min", label: "Lowest" }, { value: "max", label: "Highest" }, { value: "sd", label: "Standard deviation" },
]

/** Measures someone makes: a way of adding up, a number, and optionally who counts */
export function MeasuresPane({ measures, data, onChange }: { measures: Measure[]; data: Data; onChange: (measures: Measure[]) => void }) {
  const [draft, setDraft] = useState<Measure | null>(null)
  const numbers = data.variables.filter(v => v.kind === "number")
  const needsNumber = draft && draft.agg !== "count" && draft.agg !== "share"
  const where = draft?.where
  const kind = data.variables.find(v => v.key === where?.field)?.kind
  const ready = draft && draft.name.trim() && (!needsNumber || draft.field) && (draft.agg !== "share" || where) && (!where || where.value !== "")
  return (
    <section className="report-pane" aria-labelledby="measures-heading">
      <h2 id="measures-heading" className="stats-card-title">My measures</h2>
      {measures.length === 0 && !draft && <p className="stats-muted">Make your own, such as “people with 200 points or more”.</p>}
      <ul className="report-measures">{measures.map(m => (
        <li key={m.id}>{m.name}
          <button type="button" className="text-action" aria-label={`Remove the measure ${m.name}`} onClick={() => onChange(measures.filter(x => x.id !== m.id))}>Remove</button></li>
      ))}</ul>
      {!draft && measures.length < 30 && <div><Button variant="outline" className="dashboard-button" onClick={() => setDraft({ id: newId(), name: "", agg: "count" })}><Plus />New measure</Button></div>}
      {draft && (
        <div className="report-measure-form">
          <div className="form-field"><label htmlFor="measure-name">Measure name</label><input id="measure-name" className="form-control" maxLength={80} autoFocus value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></div>
          <div className="form-field"><label htmlFor="measure-agg">Works out</label>
            <select id="measure-agg" className="form-control" value={draft.agg} onChange={event => {
              const agg = event.target.value as Agg
              setDraft({ ...draft, agg, field: agg === "count" || agg === "share" ? null : draft.field ?? "score" })
            }}>{AGGS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}</select></div>
          {needsNumber && <div className="form-field"><label htmlFor="measure-field">Of</label><select id="measure-field" className="form-control" value={draft.field ?? ""} onChange={event => setDraft({ ...draft, field: event.target.value })}><Options variables={numbers} /></select></div>}
          <div className="form-field"><label htmlFor="measure-where">Who counts</label>
            <select id="measure-where" className="form-control" value={where?.field ?? ""} onChange={event => {
              const variable = data.variables.find(v => v.key === event.target.value)
              setDraft({ ...draft, where: variable ? { field: variable.key, op: variable.kind === "number" ? "least" : "is", value: variable.kind === "number" ? "" : categories(data.rows, variable.key)[0] ?? "" } : null })
            }}><option value="">{draft.agg === "share" ? "Choose…" : "Everyone"}</option><Options variables={data.variables} /></select></div>
          {where && (
            <div className="report-range">
              <select className="form-control" aria-label="Condition" value={where.op} onChange={event => setDraft({ ...draft, where: { ...where, op: event.target.value as "is" } })}>
                {kind === "number" ? <><option value="least">at least</option><option value="most">at most</option></> : <><option value="is">is</option><option value="not">isn't</option></>}
              </select>
              {kind === "number"
                ? <input type="number" step="any" className="form-control" aria-label="Value" value={where.value} onChange={event => setDraft({ ...draft, where: { ...where, value: event.target.value } })} />
                : <select className="form-control" aria-label="Value" value={where.value} onChange={event => setDraft({ ...draft, where: { ...where, value: event.target.value } })}>{categories(data.rows, where.field).map(v => <option key={v}>{v}</option>)}</select>}
            </div>
          )}
          <div className="stats-report-actions">
            <Button className="dashboard-button" disabled={!ready} onClick={() => { onChange([...measures, { ...draft, name: draft.name.trim() }]); setDraft(null) }}>Add measure</Button>
            <Button variant="outline" className="dashboard-button" onClick={() => setDraft(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  )
}
