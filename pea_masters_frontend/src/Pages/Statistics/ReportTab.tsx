/**
 * Statistics → Report: the pages being made or looked at, with what's chosen on them, downloads, saving and publishing,
 * and (while editing) the panes. It shows the people chosen at the top of the page. See lib/report-model.ts for how
 * filters and the layout work, and report-draft.ts for changes and undo.
 */
import { useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Download, FileText, PanelRight, Pencil, Plus, Redo2, Save, Trash2, Undo2, X } from "lucide-react"
import { msg } from "@/lib/i18n/msg"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { useSession } from "@/lib/auth"
import { georgian } from "@/lib/report-ka"
import { downloadReport, filterText, type Shown } from "@/lib/report-excel"
import {
  filtersFor, inOrder, keep, measureLibrary, newId, newVisual, reportData, SECTION_SIZES, sectionVisual, template, tidy, titleOf,
  type Choice, type Definition, type Drill, type Filter, type Page, type Visual,
} from "@/lib/report-model"
import { reportsApi, type Report } from "@/lib/reports"
import { statisticsApi, type Dashboard, type DatasetOut, type EvaluationSet, type Level, type Row, type SetChoice } from "@/lib/statistics"
import { ConfirmDialog } from "@/Pages/CvBuilder/cv-ui"
import { Canvas } from "./Canvas"
import { FieldsPane, FilterList, MeasuresPane, VisualsPane } from "./Panes"
import { InGeorgian } from "./InGeorgian"
import type { ReportDraft, SetFields } from "./report-draft"
import { LookPane } from "./ReportLook"
import { VisualView } from "./VisualView"
import { useWords } from "./words"
import "./Reports.css"

const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)
/** What goes one level down from a field */
const SHOW_BY: Partial<Record<string, string>> = { faculty: msg("Show by department"), department: msg("Show by person") }
const NEXT: Partial<Record<string, Drill>> = { faculty: "department", department: "person" }
type Down = Record<string, { field: Drill; filter: Filter }>

export function ReportTab({ orgId, set, level, levelName, personId, board, sections, data, dataError, sets, draft, fields, dirty, answers, ask, periodName, formName, onReports, onDeleted }: {
  orgId: string; set: EvaluationSet; level: Level; levelName: string; personId: string; board: Dashboard
  /** The overview's sections at this level */
  sections: string[]
  data: DatasetOut | null; dataError: string; sets: SetChoice[]; draft: ReportDraft; fields: SetFields; dirty: boolean
  answers: Record<string, Shown>; ask: (key: string) => Promise<Shown>
  periodName: string; formName: string; onReports: (report: Report) => void; onDeleted: (id: string) => void
}) {
  const t = useT()
  const g = useWords()
  const session = useSession()
  const { doc, page, report, editing } = draft
  const mine = !report || report.mine
  const [selectedId, setSelectedId] = useState("")
  const [choices, setChoices] = useState<Record<string, Choice[]>>({})
  const [carried, setCarried] = useState<Record<string, Filter[]>>({})
  const [down, setDown] = useState<Down>({})
  const [panes, setPanes] = useState(true)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")
  const [printing, setPrinting] = useState(false)
  const [asking, setAsking] = useState<"" | "page" | "report">("")
  const [bookmarking, setBookmarking] = useState<string | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener("afterprint", done)
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => window.print()))
    return () => { cancelAnimationFrame(frame); window.removeEventListener("afterprint", done) }
  }, [printing])

  const { rows, variables } = reportData(data ?? { rows: [], variables: board.variables })
  const measures = [...measureLibrary(variables), ...doc.measures]
  const definition: Definition = { ...fields, pages: doc.pages, filters: doc.filters, measures: doc.measures, bookmarks: doc.bookmarks, language: doc.language, colour: doc.colour }
  const selected = page.visuals.find(v => v.id === selectedId)
  const pageChoices = choices[page.id] ?? [], pageCarried = carried[page.id] ?? []
  const updateVisual = (v: Visual) => draft.changePage({ visuals: page.visuals.map(o => (o.id === v.id ? v : o)) }, `visual ${v.id}`)

  /* Choosing in a visual filters the page's others; choosing it again takes it back */
  const pick = (visual: Visual, field: string, value: string) => setChoices(current => {
    const own = current[page.id] ?? []
    const before = own.find(c => c.visual === visual.id && c.field === field)?.values ?? []
    const values = before.includes(value) ? before.filter(v => v !== value) : visual.type === "slicer" ? [...before, value] : [value]
    return { ...current, [page.id]: [...own.filter(c => c.visual !== visual.id), ...(values.length ? [{ visual: visual.id, field, values }] : [])] }
  })
  const clear = (visualId?: string) => setChoices(current => ({ ...current, [page.id]: visualId ? (current[page.id] ?? []).filter(c => c.visual !== visualId) : [] }))
  const drillTo = (target: Page, c: Choice) => {
    setCarried(current => ({ ...current, [target.id]: [...pageCarried, { field: c.field, values: c.values }] }))
    draft.setPageId(target.id)
    setSelectedId("")
  }
  const goDown = (c: Choice) => {
    const field = NEXT[c.field]
    if (!field) return
    setDown(current => ({ ...current, [c.visual]: { field, filter: { field: c.field, values: c.values } } }))
    clear(c.visual)
  }
  const shape = (v: Visual): Visual => (down[v.id] ? { ...v, x: down[v.id].field, filters: [...v.filters, down[v.id].filter] } : v)
  const rowsFor = (p: Page, v: Visual) => keep(rows, filtersFor(definition, p, shape(v), choices[p.id] ?? [], carried[p.id] ?? []))
  // In Georgian, the report's own words change; what people wrote themselves stays
  const ka = doc.language === "ka"
  const tr = ka ? georgian(data?.names_ka ?? {}) : (text: string) => text
  const nameOf = (v: Visual) => {
    const title = titleOf(shape(v), variables, measures, id => sets.find(s => s.period.id === id)?.period.name)
    return v.title ? title : tr(title)
  }
  const words = (content: React.ReactNode) => (ka ? <InGeorgian key={data ? "ka" : "loading"} t={tr}>{content}</InGeorgian> : content)

  /** What the server has to work out for a visual, as text; "" when it's drawn from the rows (or the overview has it) */
  const keyOf = (v: Visual, people: Row[]): string => {
    const only = people.length === rows.length ? null : people.map(r => r.person_id)
    if (v.type === "analysis" && v.source) return JSON.stringify(["analysis", v.source, only])
    if (v.type === "test" && v.x && v.y && v.x !== v.y && people.length) return JSON.stringify(["analysis", { kind: "bivariate", x: v.x, y: v.y }, only])
    return v.type === "section" && only ? JSON.stringify(["section", only]) : ""
  }
  const answerOf = (v: Visual, key: string): Shown => (v.type === "section" && !key ? { dashboard: board } : answers[key])

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what)
    setError("")
    try { await action() } catch (cause) { setError(message(cause, msg("That didn't work. Please try again."))) } finally { setBusy("") }
  }
  const save = async (): Promise<Report | null> => {
    const name = doc.name.trim()
    if (!name) {
      setError(msg("Give the report a name to save it."))
      draft.setEditing(true)
      nameInput.current?.focus()
      return null
    }
    const result = report ? await reportsApi.update(orgId, report.id, name, definition) : await reportsApi.create(orgId, name, definition)
    draft.saved(result)
    onReports(result)
    return result
  }
  const publish = async () => {
    const kept = dirty || !report ? await save() : report
    if (!kept) return
    const result = await reportsApi.publish(orgId, kept.id)
    draft.published(result)
    onReports(result)
  }
  const unpublish = async () => {
    if (!report) return
    const result = await reportsApi.unpublish(orgId, report.id)
    draft.published(result)
    onReports(result)
  }
  const remove = async () => {
    if (!report) return
    await reportsApi.remove(orgId, report.id)
    setAsking("")
    onDeleted(report.id)
  }
  const download = async (format: "pdf" | "excel") => {
    const keys = doc.pages.flatMap(p => p.visuals.map(v => keyOf(shape(v), rowsFor(p, v)))).filter(Boolean)
    const found = new Map(await Promise.all([...new Set(keys)].map(async key => [key, await ask(key)] as const)))
    await statisticsApi.reportDownloaded(orgId, set, level, format, doc.pages.map(p => p.name), draft.visuals.length)
    if (format === "pdf") { setPrinting(true); return }
    await downloadReport({ name: doc.name.trim() || tr("PEA statistics report"), period: periodName, form: formName, people: levelName || board.person?.name || "Everyone", downloadedBy: session?.name ?? "" },
      { ...definition, pages: doc.pages.map(p => ({ ...p, visuals: p.visuals.map(shape) })) }, rows, variables, measures,
      p => ({ choices: choices[p.id] ?? [], carried: carried[p.id] ?? [] }),
      (v, people) => { const key = keyOf(v, people); return v.type === "section" && !key ? { dashboard: board } : found.get(key) }, nameOf, tr)
  }

  const addPage = () => {
    const made = { ...template("blank").pages[0], name: t("Page {n}", { n: doc.pages.length + 1 }) }
    draft.change({ pages: [...doc.pages, made] })
    draft.setPageId(made.id)
    setSelectedId("")
  }
  const movePage = (step: -1 | 1) => {
    const i = doc.pages.findIndex(p => p.id === page.id)
    const next = [...doc.pages]
    if (!next[i + step]) return
    ;[next[i], next[i + step]] = [next[i + step], next[i]]
    draft.change({ pages: next })
  }
  const removePage = () => {
    const left = doc.pages.filter(p => p.id !== page.id)
    draft.change({ pages: left, bookmarks: doc.bookmarks.filter(b => b.page !== page.id) })
    draft.setPageId(left[0].id)
    setAsking("")
  }
  const removeVisual = (v: Visual) => {
    draft.changePage({ visuals: tidy(page.visuals.filter(o => o.id !== v.id)) })
    clear(v.id)
    if (selectedId === v.id) setSelectedId("")
  }

  const draw = (p: Page, v: Visual, onPick?: (field: string, value: string) => void) => {
    const shown = shape(v)
    const people = rowsFor(p, v)
    const key = keyOf(shown, people)
    const base = [...definition.filters, ...p.filters, ...shown.filters, ...(carried[p.id] ?? [])]
    const view = words(<div className={`report-drawn chart-colour-${shown.colour ?? doc.colour ?? "none"}`}>
      <VisualView visual={shown} rows={people} everyone={rows} filters={base} variables={variables} measures={measures} minimum={data?.total_minimum ?? null} title={nameOf(v)} level={level} levelName={levelName} personId={personId}
        picked={(choices[p.id] ?? []).find(c => c.visual === v.id)?.values ?? []} onPick={onPick} answer={answerOf(shown, key)} />
      {v.note && <p className="stats-note" data-verbatim>{v.note}</p>}
    </div>)
    return key ? <Asks key={key} ask={() => void ask(key)}>{view}</Asks> : view
  }

  const state = !mine ? t("By {name}. You see only the people you may see.", { name: report!.owner_name }) : !report ? (draft.visuals.length ? t("Not saved yet") : "") : dirty ? t("Unsaved changes")
    : !report.published_at ? t("Saved. Only you see it.") : report.changed_since ? t("Saved. Others see the version you published before.") : t("Published")
  const extras = [...pageCarried.length ? pageCarried : [], ...pageChoices]
  const blank = draft.visuals.length === 0 && doc.pages.length === 1
  return (
    <div className="report-page">
      <div className="report-toolbar">
        {editing && mine ? (
          <div className="form-field report-name"><label htmlFor="report-title">{t("Report name")}</label><input ref={nameInput} id="report-title" className="form-control" maxLength={120} placeholder={t("Needed only to save it")} value={doc.name} onChange={event => draft.change({ name: event.target.value }, "name")} /></div>
        ) : <h2 className="report-heading">{doc.name || t("Report")}</h2>}
        <div className="page-actions">
          {editing && <>
            <Button variant="outline" size="icon" aria-label={t("Undo")} title={t("Undo")} disabled={!draft.canUndo} onClick={draft.undo}><Undo2 /></Button>
            <Button variant="outline" size="icon" aria-label={t("Redo")} title={t("Redo")} disabled={!draft.canRedo} onClick={draft.redo}><Redo2 /></Button>
            {!blank && <Button variant="outline" className="dashboard-button" aria-pressed={!panes} onClick={() => setPanes(!panes)}><PanelRight />{panes ? t("Hide panels") : t("Show panels")}</Button>}
          </>}
          {mine && !blank && <Button variant="outline" className="dashboard-button" onClick={() => { draft.setEditing(!editing); setSelectedId("") }}>{editing ? t("Look at it") : <><Pencil />{t("Edit")}</>}</Button>}
          {mine && <Button className="dashboard-button" disabled={!dirty || busy !== ""} onClick={() => void run("save", async () => { await save() })}><Save />{busy === "save" ? t("Saving…") : t("Save")}</Button>}
          {mine && !blank && (!report?.published_at || report.changed_since || dirty) && <Button variant="outline" className="dashboard-button" disabled={busy !== ""} onClick={() => void run("publish", publish)}>{report?.published_at ? t("Publish changes") : t("Publish")}</Button>}
          {mine && report?.published_at && <Button variant="outline" className="dashboard-button" disabled={busy !== ""} onClick={() => void run("unpublish", unpublish)}>{t("Take back")}</Button>}
          {!mine && <Button variant="outline" className="dashboard-button" onClick={draft.copy}>{t("Make my own copy")}</Button>}
          <Button variant="outline" className="dashboard-button" disabled={!data || busy !== "" || draft.visuals.length === 0} onClick={() => void run("excel", () => download("excel"))}><Download />Excel</Button>
          <Button variant="outline" className="dashboard-button" disabled={!data || busy !== "" || draft.visuals.length === 0} onClick={() => void run("pdf", () => download("pdf"))}><FileText />PDF</Button>
          {report?.mine && <Button variant="outline" size="icon" className="stats-delete" aria-label={t("Delete this report")} title={t("Delete this report")} onClick={() => setAsking("report")}><Trash2 /></Button>}
        </div>
      </div>
      <p role="status" className="report-state">{state}</p>
      {(error || dataError) && <p className="form-error-summary" role="alert">{t(error || dataError)}</p>}

      {blank && editing ? (
        <section className="dashboard-card report-start" aria-labelledby="report-start-heading">
          <h2 id="report-start-heading" className="stats-card-title">{t("Your report is empty")}</h2>
          <p className="stats-muted">{t("Click “Add to report” on anything in Overview, Analyse or Compare periods, or start with:")}</p>
          <div className="stats-report-actions">
            <Button className="dashboard-button" disabled={sections.length === 0} onClick={() => draft.add(sections.map(sectionVisual))}>{t("The whole overview")}</Button>
            <Button variant="outline" className="dashboard-button" onClick={() => { const made = template("levels", g); draft.change({ pages: made.pages }); draft.setPageId(made.pages[0].id) }}>{t("Ready-made pages")}</Button>
            <Button variant="outline" className="dashboard-button" disabled={!data} onClick={() => { const made = newVisual("text", variables, []); draft.add([{ ...made, text: "" }]); setSelectedId(made.id) }}>{t("A blank page")}</Button>
          </div>
        </section>
      ) : <>
        <div className="report-tabs-row">
          <div className="stats-tabs" role="tablist" aria-label={t("Pages")}>
            {doc.pages.map(p => <button key={p.id} type="button" role="tab" aria-selected={p.id === page.id} className="stats-tab" onClick={() => { draft.setPageId(p.id); setSelectedId("") }}>{p.name || t("Page")}</button>)}
          </div>
          {editing && doc.pages.length < 12 && <Button variant="outline" className="dashboard-button" onClick={addPage}><Plus />{t("Add page")}</Button>}
          {doc.bookmarks.length > 0 && (
            <select className="form-control report-bookmarks" aria-label={t("Bookmarks")} value="" onChange={event => {
              const b = doc.bookmarks.find(x => x.id === event.target.value)
              if (!b || !doc.pages.some(p => p.id === b.page)) return
              draft.setPageId(b.page)
              setChoices(current => ({ ...current, [b.page]: b.choices }))
              setCarried(current => ({ ...current, [b.page]: b.carried }))
            }}><option value="">{t("Open a bookmark…")}</option>{doc.bookmarks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          )}
        </div>

        {extras.length > 0 && (
          <div className="report-chosen" role="group" aria-label={t("Chosen on this page")}>
            {pageCarried.map((f, i) => <span key={`c${i}`} className="report-chip">{g(filterText(f, variables))}<button type="button" aria-label={t("Clear {filter}", { filter: g(filterText(f, variables)) })} onClick={() => setCarried(current => ({ ...current, [page.id]: pageCarried.filter((_, j) => j !== i) }))}><X aria-hidden="true" /></button></span>)}
            {pageChoices.map(c => {
              const v = page.visuals.find(x => x.id === c.visual)
              return (
                <span key={c.visual} className="report-chip">{g(filterText(c, variables))}
                  <button type="button" aria-label={t("Clear {filter}", { filter: g(filterText(c, variables)) })} onClick={() => clear(c.visual)}><X aria-hidden="true" /></button>
                  {v && v.type !== "slicer" && NEXT[c.field] && shape(v).x === c.field && <button type="button" className="text-action" onClick={() => goDown(c)}>{t(SHOW_BY[c.field] ?? "")}</button>}
                  {doc.pages.filter(p => p.drill === c.field && p.id !== page.id).map(p => <button key={p.id} type="button" className="text-action" onClick={() => drillTo(p, c)}>{t("Open {name}", { name: p.name })}</button>)}
                </span>
              )
            })}
            <button type="button" className="text-action" onClick={() => { clear(); setCarried(current => ({ ...current, [page.id]: [] })) }}>{t("Clear all")}</button>
            {editing && bookmarking === null && doc.bookmarks.length < 20 && <button type="button" className="text-action" onClick={() => setBookmarking("")}>{t("Save as a bookmark")}</button>}
            {bookmarking !== null && (
              <span className="report-range">
                <input className="form-control" aria-label={t("Bookmark name")} autoFocus maxLength={60} value={bookmarking} onChange={event => setBookmarking(event.target.value)} />
                <Button variant="outline" className="dashboard-button" disabled={!bookmarking.trim()} onClick={() => { draft.change({ bookmarks: [...doc.bookmarks, { id: newId(), name: bookmarking.trim(), page: page.id, choices: pageChoices, carried: pageCarried }] }); setBookmarking(null) }}>{t("Add bookmark")}</Button>
              </span>
            )}
          </div>
        )}

        {!data && !dataError && <p role="status">{t("Working out the figures…")}</p>}
        {data && (
          <div className={editing && panes ? "report-workspace editing" : "report-workspace"}>
            <Canvas page={page} editing={editing} selectedId={selectedId} onSelect={id => { setSelectedId(id); if (id) setPanes(true) }} titleOf={nameOf}
              onPlace={visuals => draft.changePage({ visuals })} onRemove={removeVisual} goneDown={id => Boolean(down[id])}
              onUp={id => { setDown(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id))); clear(id) }}
              bodies={Object.fromEntries(page.visuals.map(v => [v.id, draw(page, v, (field, value) => pick(v, field, value))]))} />
            {editing && panes && (
              <aside className="report-panes" aria-label={t("Editing")}>
                <VisualsPane full={draft.full} onAdd={type => {
                  const made = newVisual(type, variables, page.visuals)
                  draft.changePage({ visuals: [...page.visuals, made] })
                  setSelectedId(made.id)
                }} />
                <FieldsPane visual={selected} page={page} data={{ rows, variables, measures }} onChange={updateVisual} onPlace={visuals => draft.changePage({ visuals })}
                  onRemove={() => { if (selected) removeVisual(selected) }} />
                <section className="report-pane" aria-labelledby="filters-heading">
                  <h2 id="filters-heading" className="stats-card-title">{t("Filters")}</h2>
                  <FilterList name={t("This page")} filters={page.filters} data={{ rows, variables, measures }} onChange={filters => draft.changePage({ filters }, `page filters ${page.id}`)} />
                  <FilterList name={t("The whole report")} filters={doc.filters} data={{ rows, variables, measures }} onChange={filters => draft.change({ filters }, "report filters")} />
                </section>
                <LookPane colour={doc.colour} language={doc.language} onColour={colour => draft.change({ colour })} onLanguage={language => draft.change({ language })} />
                <MeasuresPane measures={doc.measures} data={{ rows, variables, measures }} onChange={next => draft.change({ measures: next })} />
                <section className="report-pane" aria-labelledby="page-heading">
                  <h2 id="page-heading" className="stats-card-title">{t("Page")}</h2>
                  <div className="form-field"><label htmlFor="page-name">{t("Page name")}</label><input id="page-name" className="form-control" maxLength={60} value={page.name} onChange={event => draft.changePage({ name: event.target.value }, `page ${page.id}`)} /></div>
                  <div className="form-field"><label htmlFor="page-drill">{t("Open it from a chosen")}</label>
                    <select id="page-drill" className="form-control" value={page.drill ?? ""} onChange={event => draft.changePage({ drill: (event.target.value || null) as Drill | null })}><option value="">{t("Nothing")}</option><option value="faculty">{t("Faculty")}</option><option value="department">{t("Department")}</option><option value="person">{t("Person")}</option></select></div>
                  <div className="stats-report-actions">
                    <Button variant="outline" className="dashboard-button" disabled={doc.pages[0].id === page.id} onClick={() => movePage(-1)}>{t("Move left")}</Button>
                    <Button variant="outline" className="dashboard-button" disabled={doc.pages.at(-1)?.id === page.id} onClick={() => movePage(1)}>{t("Move right")}</Button>
                    <Button variant="outline" className="dashboard-button stats-delete" disabled={doc.pages.length === 1} onClick={() => setAsking("page")}>{t("Remove page")}</Button>
                  </div>
                  {doc.bookmarks.length > 0 && <><p className="stats-checks-group">{t("Bookmarks")}</p><ul className="report-measures">{doc.bookmarks.map(b => <li key={b.id}>{b.name}<button type="button" className="text-action" aria-label={t("Remove the bookmark {name}", { name: b.name })} onClick={() => draft.change({ bookmarks: doc.bookmarks.filter(x => x.id !== b.id) })}>{t("Remove")}</button></li>)}</ul></>}
                </section>
              </aside>
            )}
          </div>
        )}
      </>}

      <ConfirmDialog open={asking === "page"} title={t("Remove “{name}”?", { name: page.name })} confirmLabel={t("Remove page")} danger description={t("Its blocks go too. You can undo this.")} onCancel={() => setAsking("")} onConfirm={removePage} />
      <ConfirmDialog open={asking === "report"} title={t("Delete “{name}”?", { name: report?.name ?? "" })} confirmLabel={t("Delete report")} danger
        description={report?.published_at ? t("It's gone for everyone, not just you. The evaluations aren't touched.") : t("The evaluations aren't touched.")}
        onCancel={() => setAsking("")} onConfirm={() => void run("delete", remove)} />
      {printing && data && createPortal(
        <div className="stats-report" aria-hidden="true">
          {words(<header className="stats-report-cover">
            <p className="stats-report-org">Personnel Evaluation · PEA</p>{doc.name.trim() ? <h1 data-verbatim>{doc.name}</h1> : <h1>Statistics report</h1>}
            <dl><div><dt>Period</dt><dd data-verbatim>{periodName}</dd></div><div><dt>Form</dt><dd>{formName}</dd></div><div><dt>People</dt><dd>{levelName || board.person?.name || "Everyone"}</dd></div>
              {doc.filters.length > 0 && <div><dt>Filters</dt><dd>{doc.filters.map(f => filterText(f, variables)).join("; ")}</dd></div>}
              <div><dt>Downloaded</dt><dd>{new Date().toLocaleString("en-GB")} · {session?.name}</dd></div></dl>
            <p className="stats-muted">Only submitted forms have scores; drafts stay private. p &lt; 0.05 is read as unlikely to be chance, and a relationship isn't a cause. Contains personal data: keep it safe and delete it when it's no longer needed.</p>
          </header>)}
          {doc.pages.filter(p => p.visuals.length > 0).map((p, i) => (
            <section key={p.id} className={i ? "report-print-page next" : "report-print-page"}>
              {doc.pages.length > 1 && <h2>{p.name}</h2>}
              {[...(carried[p.id] ?? []), ...(choices[p.id] ?? [])].length > 0 && words(<p className="stats-muted">{`Showing ${[...(carried[p.id] ?? []), ...(choices[p.id] ?? [])].map(f => filterText(f, variables)).join("; ")}.`}</p>)}
              <div className="report-print-grid">{inOrder(p.visuals).filter(v => v.type !== "slicer").map(v => (
                <section key={v.id} className="dashboard-card" style={{ gridColumn: `span ${v.type === "analysis" || (v.section && SECTION_SIZES[v.section][0] === 12) ? 12 : v.width <= 3 ? 3 : v.width <= 6 ? 6 : 12}` }}>{v.type !== "text" && <h3 className="report-visual-title">{nameOf(v)}</h3>}{draw(p, v)}</section>
              ))}</div>
            </section>
          ))}
        </div>, document.body)}
    </div>
  )
}

/** Asks for an answer once it's shown */
function Asks({ ask, children }: { ask: () => void; children: React.ReactNode }) {
  const start = useRef(ask)
  useEffect(() => { start.current() }, [])
  return children
}
