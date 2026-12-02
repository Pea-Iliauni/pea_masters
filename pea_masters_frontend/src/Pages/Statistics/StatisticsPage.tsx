import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { ArrowDown, ArrowUp, Download, FileText, Minus, Play, Plus, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceLayout } from "@/components/layout/WorkspaceLayout"
import { BoxPlots, Bars, Heatmap, Histogram, QQPlot, Scatter } from "@/components/charts/Charts"
import { ChangeBars, LineChart, SeriesBars, SlopeChart, Strip, Violin } from "@/components/charts/MoreCharts"
import { ApiError } from "@/lib/api"
import { peopleOrganizations, useSession } from "@/lib/auth"
import { useLanguage } from "@/lib/language-context"
import { localName, structureApi, type Unit } from "@/lib/people"
import {
  countsByBands, countsByGroup, cumulativeOf, groupOf, groupsByBand, meanLine, METHOD_PLOTS, PERIOD_PLOTS, PLOT_LABELS, plotsFor, type Plot,
} from "@/lib/plots"
import {
  fmt, pText, statisticsApi, type Analysis, type AnalysisSource, type Board, type BoardDefinition, type BoardItem, type Comparison,
  type Crosstab, type Dashboard, type DatasetOut, type EvaluationSet, type Frequencies, type Include, type Level,
  type PeriodComparison, type SetChoice, type Univariate, type Variable,
} from "@/lib/statistics"
import { analysisTitle, downloadStatisticsReport, SECTION_TITLES, type ReportMeta, type ReportPart } from "@/lib/statistics-report"
import { SeveralForm, SeveralView } from "./SeveralVariables"
import { METHODS, plainVariables, variableLabel, type SeveralChoice } from "./several"
import { ConfirmDialog } from "@/Pages/CvBuilder/cv-ui"
import "@/components/forms/forms.css"
import "./StatisticsPage.css"

const INCLUDE: { value: Include; label: string; hint: string }[] = [
  { value: "submitted", label: "Submitted forms", hint: "Everything sent to a coordinator, reviewed or not" },
  { value: "approved", label: "Approved forms only", hint: "Final results" },
  { value: "sent", label: "Every form sent", hint: "Also forms not submitted yet (they have no scores)" },
]

const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)

/** A board item on this page: with an id of its own, for React and for moving it (never saved) */
type Item = BoardItem & { uid: string }
const withUid = (item: BoardItem): Item => ({ ...item, uid: crypto.randomUUID() })

/** The standard sections of a level, in order: what the report holds until it's changed */
const STANDARD: Record<"person" | "other", string[]> = {
  person: ["person", "person-chart"],
  other: ["figures", "distribution", "groups", "parts", "statuses", "items"],
}
const standardItems = (level: Level): Item[] =>
  STANDARD[level === "person" ? "person" : "other"].map(section => withUid({ type: "section", section, note: "" }))

/** Just what a board keeps of an item, in a fixed order (so two definitions compare as text) */
function plainItem(item: BoardItem): BoardItem {
  return item.type === "section"
    ? { type: "section", section: item.section, note: item.note ?? "" }
    : {
      type: "analysis", kind: item.kind, x: item.x, y: item.y ?? null, plot: item.plot, note: item.note ?? "",
      ...(item.kind === "multivariate" ? { variables: item.variables, clusters: item.clusters ?? null, impute: item.impute ?? false } : {}),
      ...(item.kind === "periods" ? { other_period_id: item.other_period_id, other_form_ref: item.other_form_ref } : {}),
    }
}
const plainDefinition = (d: BoardDefinition): BoardDefinition => ({
  period_id: d.period_id, form_ref: d.form_ref, include: d.include, level: d.level, unit_id: d.unit_id ?? null,
  person_id: d.person_id ?? null, items: d.items.map(plainItem),
})

/** Administration → Statistics: Admins see the whole organization, Coordinators the Researchers they coordinate */
export function StatisticsPage() {
  const session = useSession()
  const { language } = useLanguage()
  const organizations = session ? peopleOrganizations(session) : []
  const [orgId, setOrgId] = useState(organizations[0]?.id ?? "")
  const org = organizations.find(item => item.id === orgId) ?? organizations[0]
  const isAdmin = Boolean(session?.isRoot || org?.roles.includes("admin"))

  const [sets, setSets] = useState<SetChoice[] | null>(null)
  const [units, setUnits] = useState<Unit[]>([])
  const [loadError, setLoadError] = useState("")
  const [periodId, setPeriodId] = useState("")
  const [formRef, setFormRef] = useState("")
  const [include, setInclude] = useState<Include>("submitted")
  const [level, setLevel] = useState<Level | null>(null)
  const [facultyId, setFacultyId] = useState("")
  const [departmentId, setDepartmentId] = useState("")
  const [personId, setPersonId] = useState("")
  // The report's contents, in order (null: the level's standard sections), and the board they came from
  const [items, setItems] = useState<Item[] | null>(null)
  const [boards, setBoards] = useState<Board[]>([])
  const [openId, setOpenId] = useState("")

  useEffect(() => {
    if (!org) return
    let cancelled = false
    Promise.all([statisticsApi.sets(org.id), structureApi.list(org.id), statisticsApi.boards.list(org.id)]).then(([found, structure, saved]) => {
      if (cancelled) return
      setSets(found)
      setUnits(structure)
      setBoards(saved)
      setLoadError("")
    }).catch(cause => { if (!cancelled) setLoadError(message(cause, "Statistics couldn't be loaded.")) })
    return () => { cancelled = true }
  }, [org])

  const choice = sets?.find(s => s.period.id === periodId) ?? sets?.[0]
  const form = choice?.forms.find(f => f.form_ref === formRef) ?? choice?.forms[0]
  const faculties = units.filter(u => u.kind === "faculty")
  const departments = units.filter(u => u.kind === "department" && (!facultyId || u.parent_id === facultyId))
  const levels: Level[] = isAdmin ? ["university", "faculty", "department", "person"] : ["department", "person"]
  const shownLevel: Level = level && levels.includes(level) ? level : levels[0]
  const faculty = faculties.find(u => u.id === facultyId) ?? faculties[0]
  const department = units.find(u => u.id === departmentId && u.kind === "department") ?? departments[0]

  const unitIds = shownLevel === "faculty" && faculty ? [faculty.id]
    : shownLevel === "department" && isAdmin && department ? [department.id] : []
  const evaluationSet: EvaluationSet | null = choice && form
    ? { period_id: choice.period.id, form_ref: form.form_ref, include, unit_ids: unitIds } : null
  const levelName = shownLevel === "university" ? "Everyone" : shownLevel === "faculty" ? (faculty ? localName(faculty.name, language) : "")
    : shownLevel === "department" ? (isAdmin ? (department ? localName(department.name, language) : "") : "Your researchers") : ""

  const open = boards.find(b => b.id === openId)
  const shownItems = items ?? standardItems(shownLevel)
  const definition: BoardDefinition = {
    period_id: choice?.period.id ?? null, form_ref: form?.form_ref ?? null, include, level: shownLevel,
    unit_id: unitIds[0] ?? null, person_id: shownLevel === "person" ? personId || null : null,
    items: shownItems.map(plainItem),
  }

  /** Opening a board sets everything it keeps; the figures are worked out again, for what this person may see */
  const openBoard = (board: Board | undefined) => {
    setOpenId(board?.id ?? "")
    if (!board) { setItems(null); return }
    const d = board.definition
    setPeriodId(d.period_id ?? "")
    setFormRef(d.form_ref ?? "")
    setInclude(d.include)
    setLevel(d.level)
    if (d.level === "faculty") setFacultyId(d.unit_id ?? "")
    if (d.level === "department") setDepartmentId(d.unit_id ?? "")
    setPersonId(d.person_id ?? "")
    setItems(d.items.map(withUid))
  }

  return (
    <WorkspaceLayout breadcrumb={[{ label: "Statistics" }]}>
      {() => (
        <div className="dashboard-content statistics-page">
          <div className="page-heading">
            <div>
              <h1>Statistics</h1>
              <p>{isAdmin ? "Evaluation results across the university: by faculty, department and person." : "Evaluation results of the researchers you coordinate."}</p>
            </div>
            {organizations.length > 1 && (
              <div className="page-actions">
                <select className="form-control org-select" aria-label="Organization" value={org?.id} onChange={event => { setSets(null); setBoards([]); setOpenId(""); setItems(null); setOrgId(event.target.value) }}>
                  {organizations.map(item => <option key={item.id} value={item.id}>{localName(item.name, language)}</option>)}
                </select>
              </div>
            )}
          </div>

          {loadError && <p className="form-error-summary" role="alert">{loadError}</p>}
          {sets === null && !loadError && <p role="status">Loading…</p>}
          {sets?.length === 0 && (
            <section className="dashboard-card"><h2 className="stats-empty">No evaluations yet</h2><p className="stats-muted">Statistics appear once forms have been sent for an evaluation period (Administration → Evaluations).</p></section>
          )}

          {choice && form && evaluationSet && (
            <>
              <BoardsBar key={`${org!.id}-${openId}`} orgId={org!.id} boards={boards} open={open} definition={definition}
                onOpen={openBoard} onSaved={(board, created) => {
                  setBoards(current => created ? [board, ...current] : current.map(b => (b.id === board.id ? board : b)))
                  setOpenId(board.id)
                  setItems(board.definition.items.map(withUid))
                }} onDeleted={id => { setBoards(current => current.filter(b => b.id !== id)); setOpenId("") }} />

              <section className="dashboard-card stats-set" aria-labelledby="set-heading">
                <h2 id="set-heading" className="stats-card-title">Evaluation set</h2>
                {open && open.definition.period_id && open.definition.period_id !== choice.period.id && (
                  <p className="stats-muted" role="status">This board's period isn't available, so the latest is shown.</p>
                )}
                <div className="stats-set-fields">
                  <div className="form-field">
                    <label htmlFor="stats-period">Period</label>
                    <select id="stats-period" className="form-control" value={choice.period.id} onChange={event => { setPeriodId(event.target.value); setFormRef(""); setPersonId("") }}>
                      {sets!.map(s => <option key={s.period.id} value={s.period.id}>{s.period.name}</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="stats-form">Form</label>
                    <select id="stats-form" className="form-control" value={form.form_ref} onChange={event => { setFormRef(event.target.value); setPersonId("") }}>
                      {choice.forms.map(f => <option key={f.form_ref} value={f.form_ref}>{f.name.en} ({f.submitted} of {f.sent} submitted)</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="stats-include">Which forms count</label>
                    <select id="stats-include" className="form-control" aria-describedby="stats-include-hint" value={include} onChange={event => setInclude(event.target.value as Include)}>
                      {INCLUDE.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    <p id="stats-include-hint" className="field-hint">{INCLUDE.find(o => o.value === include)?.hint}</p>
                  </div>
                </div>

                <div className="stats-levels" role="tablist" aria-label="Level">
                  {levels.map(value => (
                    <button key={value} type="button" role="tab" aria-selected={shownLevel === value} className="stats-level"
                      onClick={() => { setLevel(value); if (!open && (value === "person") !== (shownLevel === "person")) setItems(null) }}>
                      {value === "university" ? "University" : value === "faculty" ? "Faculty" : value === "department" ? (isAdmin ? "Department" : "My researchers") : "Person"}
                    </button>
                  ))}
                </div>
                {shownLevel === "faculty" && (
                  <div className="form-field stats-unit">
                    <label htmlFor="stats-faculty">Faculty</label>
                    <select id="stats-faculty" className="form-control" value={faculty?.id ?? ""} onChange={event => setFacultyId(event.target.value)}>
                      {faculties.map(u => <option key={u.id} value={u.id}>{localName(u.name, language)}</option>)}
                    </select>
                  </div>
                )}
                {shownLevel === "department" && isAdmin && (
                  <div className="form-field stats-unit">
                    <label htmlFor="stats-department">Department</label>
                    <select id="stats-department" className="form-control" value={department?.id ?? ""} onChange={event => setDepartmentId(event.target.value)}>
                      {units.filter(u => u.kind === "department").map(u => <option key={u.id} value={u.id}>{localName(u.name, language)}</option>)}
                    </select>
                  </div>
                )}
              </section>

              <StatisticsBody key={JSON.stringify([org!.id, evaluationSet, shownLevel, personId])} orgId={org!.id} set={evaluationSet}
                level={shownLevel} levelName={levelName} personId={personId} onPerson={setPersonId}
                periodName={choice.period.name} formName={form.name.en} boardName={open?.name ?? ""}
                items={shownItems} onItems={setItems} sets={sets!} />
            </>
          )}
        </div>
      )}
    </WorkspaceLayout>
  )
}

/* ---------- Boards: saved setups ---------- */

/** Choosing, saving and sharing boards. Remounted when another board is opened, so its form starts afresh. */
function BoardsBar({ orgId, boards, open, definition, onOpen, onSaved, onDeleted }: {
  orgId: string; boards: Board[]; open: Board | undefined; definition: BoardDefinition
  onOpen: (board: Board | undefined) => void; onSaved: (board: Board, created: boolean) => void; onDeleted: (id: string) => void
}) {
  const mine = boards.filter(b => b.mine)
  const shared = boards.filter(b => !b.mine)
  const [name, setName] = useState(open?.mine ? open.name : "")
  const [share, setShare] = useState(open?.mine ? open.shared : false)
  const [copying, setCopying] = useState(false)
  const [copyName, setCopyName] = useState(open ? `Copy of ${open.name}` : "")
  const [copyShare, setCopyShare] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [deleting, setDeleting] = useState(false)

  const changed = open !== undefined && (
    JSON.stringify(plainDefinition(open.definition)) !== JSON.stringify(plainDefinition(definition))
    || (open.mine && (name.trim() !== open.name || share !== open.shared)))

  const save = async (create: boolean) => {
    const boardName = (create ? copyName : name).trim()
    if (!boardName) { setError("Give the board a name."); return }
    setBusy(true)
    setError("")
    try {
      const body = { name: boardName, shared: create ? copyShare : share, definition: plainDefinition(definition) }
      const board = create || !open ? await statisticsApi.boards.create(orgId, body) : await statisticsApi.boards.update(orgId, open.id, body)
      onSaved(board, create || !open)
      setCopying(false)
    } catch (cause) {
      setError(message(cause, "The board couldn't be saved."))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!open) return
    setBusy(true)
    try {
      await statisticsApi.boards.remove(orgId, open.id)
      setDeleting(false)
      onDeleted(open.id)
    } catch (cause) {
      setError(message(cause, "The board couldn't be deleted."))
      setBusy(false)
    }
  }

  return (
    <section className="dashboard-card stats-boards" aria-labelledby="boards-heading">
      <div className="stats-boards-row">
        <h2 id="boards-heading" className="stats-card-title">Board</h2>
        <select className="form-control stats-board-select" aria-label="Board" value={open?.id ?? ""}
          onChange={event => onOpen(boards.find(b => b.id === event.target.value))}>
          <option value="">{open ? "New board" : "New board (not saved)"}</option>
          {mine.length > 0 && <optgroup label="Your boards">{mine.map(b => <option key={b.id} value={b.id}>{b.name}{b.shared ? " (shared)" : ""}</option>)}</optgroup>}
          {shared.length > 0 && <optgroup label="Shared with you">{shared.map(b => <option key={b.id} value={b.id}>{b.name} · {b.owner_name}</option>)}</optgroup>}
        </select>
        <p className="stats-muted" role="status">
          {!open ? "A board keeps this setup: the set, the level, and the report's sections, analyses and notes, in order."
            : !open.mine ? `Shared by ${open.owner_name}. You see only the people you may see; save a copy to change it.`
              : changed ? "Unsaved changes." : "Saved."}
        </p>
      </div>

      {open?.mine && (
        <div className="stats-boards-row">
          <div className="form-field">
            <label htmlFor="board-name">Name</label>
            <input id="board-name" className="form-control" maxLength={120} value={name} onChange={event => setName(event.target.value)} />
          </div>
          <label className="stats-include">
            <input type="checkbox" checked={share} onChange={event => setShare(event.target.checked)} />
            <span>Share with the organization's Admins and Coordinators (they can open it, not change it)</span>
          </label>
          <div className="stats-report-actions">
            <Button className="dashboard-button" disabled={busy || !changed} onClick={() => void save(false)}><Save />Save changes</Button>
            <Button variant="outline" className="dashboard-button stats-delete" disabled={busy} onClick={() => setDeleting(true)}>Delete</Button>
          </div>
        </div>
      )}

      {copying ? (
        <div className="stats-boards-row">
          <div className="form-field">
            <label htmlFor="board-copy-name">{open ? "Name of the new board" : "Board name"}</label>
            <input id="board-copy-name" className="form-control" maxLength={120} value={copyName} onChange={event => setCopyName(event.target.value)} />
          </div>
          <label className="stats-include">
            <input type="checkbox" checked={copyShare} onChange={event => setCopyShare(event.target.checked)} />
            <span>Share with the organization's Admins and Coordinators</span>
          </label>
          <div className="stats-report-actions">
            <Button className="dashboard-button" disabled={busy} onClick={() => void save(true)}><Save />Save board</Button>
            <Button variant="outline" className="dashboard-button" disabled={busy} onClick={() => { setCopying(false); setError("") }}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div><Button variant="outline" className="dashboard-button" onClick={() => setCopying(true)}><Plus />{open ? "Save as a new board" : "Save as a board"}</Button></div>
      )}
      {error && <p className="form-error-summary" role="alert">{error}</p>}

      <ConfirmDialog open={deleting} title={`Delete “${open?.name ?? ""}”?`} confirmLabel="Delete board" danger
        description={open?.shared ? "It's gone for everyone it's shared with too. The figures themselves aren't touched." : "The figures themselves aren't touched."}
        onCancel={() => setDeleting(false)} onConfirm={() => void remove()} />
    </section>
  )
}

/** A table that may scroll sideways: focusable and named, so it can be scrolled from the keyboard */
function TableWrap({ children, label = "Table" }: { children: React.ReactNode; label?: string }) {
  return <div className="data-table-wrap" tabIndex={0} role="region" aria-label={label}>{children}</div>
}

type Tab = "overview" | "analyse" | "periods" | "data"

const INCLUDE_LABEL: Record<Include, string> = { submitted: "Submitted forms", approved: "Approved forms only", sent: "Every form sent" }

/** What an analysis is worked out from, as text (the plot only changes how it's drawn) */
const analysisKey = (item: AnalysisSource) => JSON.stringify(
  [item.kind, item.x, item.y ?? null, item.other_period_id ?? null, item.other_form_ref ?? null,
    ...(item.kind === "multivariate" ? [item.variables ?? [], item.clusters ?? null, item.impute ?? false] : [])])
function sourceOf(key: string): AnalysisSource {
  const [kind, x, y, other_period_id, other_form_ref, variables, clusters, impute] = JSON.parse(key)
  return { kind, x, y, other_period_id, other_form_ref, variables, clusters, impute }
}

/** Whether a report item is this analysis, drawn with this plot */
const isSpec = (item: BoardItem, spec: Spec) =>
  item.type === "analysis" && analysisKey(item) === analysisKey(spec) && item.plot === spec.plot

type Outcome = { analysis: Analysis } | { error: string }

/** The figures for one evaluation set and level; remounted (fresh state) whenever either changes */
function StatisticsBody({ orgId, set, level, levelName, personId, onPerson, periodName, formName, boardName, items, onItems, sets }: {
  orgId: string; set: EvaluationSet; level: Level; levelName: string; personId: string; onPerson: (id: string) => void
  periodName: string; formName: string; boardName: string; items: Item[]; onItems: (items: Item[]) => void; sets: SetChoice[]
}) {
  const session = useSession()
  const [board, setBoard] = useState<Dashboard | null>(null)
  const [error, setError] = useState("")
  const [tab, setTab] = useState<Tab>("overview")
  // The analyses in the report, worked out for this set: kept by what they're worked out from
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({})
  const asked = useRef(new Set<string>())
  const [editingNote, setEditingNote] = useState("")
  const [printing, setPrinting] = useState(false)
  const [reportError, setReportError] = useState("")
  const [preparing, setPreparing] = useState<"" | "pdf" | "excel">("")

  useEffect(() => {
    let cancelled = false
    statisticsApi.dashboard(orgId, set, level, level === "person" ? personId || undefined : undefined)
      .then(result => { if (!cancelled) setBoard(result) })
      .catch(cause => { if (!cancelled) setError(message(cause, "The statistics couldn't be worked out.")) })
    return () => { cancelled = true }
  }, [orgId, set, level, personId])

  // The report's analyses (from a board, or added from Analyse): each worked out once for this set
  const wanted = [...new Set(items.flatMap(item => (item.type === "analysis" ? [analysisKey(item)] : [])))].join("\n")
  useEffect(() => {
    for (const key of wanted ? wanted.split("\n") : []) {
      if (asked.current.has(key)) continue
      asked.current.add(key)
      statisticsApi.analyze(orgId, set, level, sourceOf(key))
        .then(analysis => setOutcomes(current => ({ ...current, [key]: { analysis } })))
        .catch(cause => setOutcomes(current => ({ ...current, [key]: { error: message(cause, "This analysis couldn't be worked out.") } })))
    }
  }, [wanted, orgId, set, level])

  // Printing: once the report is laid out (off screen, at paper width, so the charts fit the page), print it
  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener("afterprint", done)
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => window.print()))
    return () => { cancelAnimationFrame(frame); window.removeEventListener("afterprint", done) }
  }, [printing])

  if (error) return <p className="form-error-summary" role="alert">{error}</p>
  if (!board) return <p role="status">Working out the statistics…</p>

  const available = sectionsOf(board, level)
  const labelOf = (key: string) => variableLabel(key, board.variables)
  // What's shown of the board here: sections this level has, and every analysis
  const listed = items.filter(item => item.type === "analysis" || available.includes(item.section))
  const chosen = listed.flatMap(item => (item.type === "section" ? [item.section] : []))
  const analysisItems = listed.filter(item => item.type === "analysis")
  const pending = analysisItems.some(item => !outcomes[analysisKey(item)])
  let number = 0
  const parts: ReportPart[] = listed.flatMap((item): ReportPart[] => {
    if (item.type === "section") return [{ type: "section", id: item.section, note: item.note }]
    const outcome = outcomes[analysisKey(item)]
    return outcome && "analysis" in outcome ? [{ type: "analysis", number: ++number, analysis: outcome.analysis, plot: item.plot, note: item.note }] : []
  })
  const meta: ReportMeta = {
    title: "PEA statistics report", period: periodName, form: formName, include: INCLUDE_LABEL[set.include],
    level: level === "person" ? (board.person?.name ?? "Person") : levelName || "Everyone",
    downloadedBy: session?.name ?? "", board: boardName || undefined,
  }
  const titleOf = (item: Item) => item.type === "section" ? SECTION_TITLES[item.section]
    : item.kind === "periods" ? `${labelOf(item.x)}: compared with ${sets.find(s => s.period.id === item.other_period_id)?.period.name ?? "another period"}`
    : item.kind === "multivariate" ? `${METHODS.find(m => m.value === item.x)?.title ?? item.x}${item.y ? `: ${labelOf(item.y)}` : ""}`
    : item.y ? `${labelOf(item.x)} and ${labelOf(item.y)}` : labelOf(item.x)

  const include = (id: string) => ({
    checked: items.some(item => item.type === "section" && item.section === id),
    onChange: (on: boolean) => {
      if (!on) { onItems(items.filter(item => !(item.type === "section" && item.section === id))); return }
      // Back where it belongs: before the first section that comes after it in the standard order
      const order = STANDARD[level === "person" ? "person" : "other"]
      const at = items.findIndex(item => item.type === "section" && order.indexOf(item.section) > order.indexOf(id))
      const next = [...items]
      next.splice(at === -1 ? next.length : at, 0, withUid({ type: "section", section: id, note: "" }))
      onItems(next)
    },
  })
  // An analysis goes in the report with what it found, so it isn't worked out twice
  const inReport = (spec: Spec) => items.some(item => isSpec(item, spec))
  const takeOut = (spec: Spec) => onItems(items.filter(item => !isSpec(item, spec)))
  const putIn = (spec: Spec, analysis: Analysis) => {
    setOutcomes(current => ({ ...current, [analysisKey(spec)]: { analysis } }))
    asked.current.add(analysisKey(spec))
    onItems([...items, withUid({ type: "analysis", ...spec, note: "" })])
  }
  const move = (uid: string, step: -1 | 1) => {
    const shown = listed.map(item => item.uid)
    const other = shown[shown.indexOf(uid) + step]
    if (!other) return
    const a = items.findIndex(item => item.uid === uid), b = items.findIndex(item => item.uid === other)
    const next = [...items];
    [next[a], next[b]] = [next[b], next[a]]
    onItems(next)
  }
  const setNote = (uid: string, note: string) => onItems(items.map(item => (item.uid === uid ? { ...item, note } : item)))

  const download = async (format: "pdf" | "excel") => {
    setPreparing(format)
    setReportError("")
    try {
      await statisticsApi.reportDownloaded(orgId, set, level, format, chosen, parts.length - chosen.length)
      if (format === "excel") await downloadStatisticsReport(meta, board, parts)
      else setPrinting(true)
    } catch (cause) {
      setReportError(message(cause, "The report couldn't be made. Try again."))
    } finally {
      setPreparing("")
    }
  }

  return (
    <div className="stats-body">
      {level === "person" && (
        <div className="form-field stats-person">
          <label htmlFor="stats-person">Person</label>
          <select id="stats-person" className="form-control" value={personId} onChange={event => onPerson(event.target.value)}>
            <option value="">Choose a person…</option>
            {board.people.map(p => <option key={p.id} value={p.id}>{p.name} ({p.department})</option>)}
          </select>
        </div>
      )}
      <section className="dashboard-card stats-report-bar" aria-labelledby="report-heading">
        <div className="stats-report-head">
          <div>
            <h2 id="report-heading" className="stats-card-title">Report</h2>
            <p className="stats-muted">
              {chosen.length} of {available.length} overview {available.length === 1 ? "section" : "sections"}
              {analysisItems.length ? ` and ${analysisItems.length} ${analysisItems.length === 1 ? "analysis" : "analyses"}` : ""}, in this order. Untick a section to leave it out; add analyses from Analyse.
            </p>
          </div>
          <div className="stats-report-actions">
            <Button variant="outline" className="dashboard-button" disabled={preparing !== "" || pending || parts.length === 0} onClick={() => void download("excel")}><Download />{preparing === "excel" ? "Preparing…" : "Report (Excel)"}</Button>
            <Button className="dashboard-button" disabled={preparing !== "" || pending || parts.length === 0} onClick={() => void download("pdf")}><FileText />{preparing === "pdf" ? "Preparing…" : "Report (PDF)"}</Button>
          </div>
        </div>
        {listed.length > 0 && (
          <ol className="stats-items">
            {listed.map((item, index) => {
              const title = titleOf(item)
              const outcome = item.type === "analysis" ? outcomes[analysisKey(item)] : undefined
              return (
                <li key={item.uid} className="stats-item">
                  <div className="stats-item-row">
                    <span className="stats-item-title">
                      {title}
                      {item.type === "analysis" && <small> · {PLOT_LABELS[item.plot as Plot] ?? item.plot}{!outcome ? " · working it out…" : "error" in outcome ? ` · ${outcome.error}` : ""}</small>}
                    </span>
                    <span className="stats-item-actions">
                      <Button variant="ghost" size="icon-sm" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => move(item.uid, -1)}><ArrowUp /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Move ${title} down`} disabled={index === listed.length - 1} onClick={() => move(item.uid, 1)}><ArrowDown /></Button>
                      <button type="button" className="text-action" aria-expanded={editingNote === item.uid} aria-label={`${item.note ? "Edit note" : "Add note"} on ${title}`} onClick={() => setEditingNote(editingNote === item.uid ? "" : item.uid)}>{item.note ? "Edit note" : "Add note"}</button>
                      <button type="button" className="text-action" aria-label={`Remove ${title} from the report`} onClick={() => onItems(items.filter(i => i.uid !== item.uid))}>Remove</button>
                    </span>
                  </div>
                  {editingNote === item.uid
                    ? <textarea className="form-control stats-note-input" aria-label={`Note on ${title}`} maxLength={2000} rows={3} value={item.note}
                        placeholder="What this shows, for whoever reads the report" onChange={event => setNote(item.uid, event.target.value)} />
                    : item.note && <p className="stats-note">{item.note}</p>}
                </li>
              )
            })}
          </ol>
        )}
        {reportError && <p className="form-error-summary" role="alert">{reportError}</p>}
      </section>
      <div className="stats-tabs" role="tablist" aria-label="View">
        {(["overview", "analyse", "periods", "data"] as Tab[]).map(value => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} className="stats-tab" onClick={() => setTab(value)}>
            {value === "overview" ? "Overview" : value === "analyse" ? "Analyse" : value === "periods" ? "Compare periods" : "Data"}
          </button>
        ))}
      </div>
      {tab === "overview" && <Overview board={board} level={level} levelName={levelName} personChosen={Boolean(personId)} include={include}
        notes={new Map(items.flatMap(item => (item.type === "section" && item.note ? [[item.section, item.note] as const] : [])))} />}
      {tab === "analyse" && <Analyse orgId={orgId} set={set} level={level} variables={board.variables} inReport={inReport} onRemove={takeOut} onAdd={putIn} />}
      {tab === "periods" && <ComparePeriods orgId={orgId} set={set} level={level} variables={board.variables} sets={sets} personId={level === "person" ? personId : ""}
        inReport={inReport} onRemove={takeOut} onAdd={putIn} />}
      {tab === "data" && <DataView orgId={orgId} set={set} levelName={levelName} />}
      {printing && createPortal(<StatisticsReport meta={meta} board={board} level={level} levelName={levelName} parts={parts} />, document.body)}
    </div>
  )
}

/* ---------- Overview: the standard dashboard of a level, section by section ---------- */

/** The sections a level has, in order (the report keeps the same order) */
function sectionsOf(board: Dashboard, level: Level): string[] {
  if (level === "person") return board.person ? ["person", "person-chart"] : []
  return ["figures", "distribution", ...(board.groups?.groups.length ? ["groups"] : []), "parts", "statuses", ...(board.items.length ? ["items"] : [])]
}

const WIDE = new Set(["figures", "distribution", "groups", "items", "person", "person-chart"])

/** One section of the overview: the same on screen (with its "Include in report" box) and in the printed report */
export function Section({ id, board, levelName, prefix = "", include, note }: {
  id: string; board: Dashboard; levelName: string; prefix?: string
  include?: { checked: boolean; onChange: (on: boolean) => void }; note?: string
}) {
  const scoreLabel = board.score_key === "final_score" ? "Final score" : "Score (approved entries)"
  const heading = `${prefix}${id}-heading`
  const k = board.kpis
  const d = board.distribution
  const p = board.person
  const title = id === "distribution" ? `${scoreLabel}: distribution` : id === "groups" ? `By ${board.groups?.by}`
    : id === "person" ? (p?.name ?? "Person") : id === "items" ? "Items: what people enter, and what gets rejected" : SECTION_TITLES[id]
  return (
    <section className={`dashboard-card stats-section${WIDE.has(id) ? " stats-wide" : ""}`} aria-labelledby={heading}>
      <div className="stats-section-head">
        <h2 id={heading} className="stats-card-title">{title}</h2>
        {include && (
          <label className="stats-include">
            <input type="checkbox" checked={include.checked} onChange={event => include.onChange(event.target.checked)} />
            <span>Include in report</span>
          </label>
        )}
      </div>
      {note && <p className="stats-note">{note}</p>}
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
    </section>
  )
}

function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="stats-kpi"><p className="stats-kpi-label">{label}</p><p className="stats-kpi-value">{value}</p>{note && <small>{note}</small>}</div>
}

function Warnings({ items }: { items?: string[] }) {
  return items?.length ? <ul className="stats-warnings">{items.map(w => <li key={w}>{w}</li>)}</ul> : null
}

function Overview({ board, level, levelName, personChosen, include, notes }: {
  board: Dashboard; level: Level; levelName: string; personChosen: boolean
  include: (id: string) => { checked: boolean; onChange: (on: boolean) => void }; notes: Map<string, string>
}) {
  if (level === "person" && (!personChosen || !board.person)) {
    return <p className="stats-muted">Choose a person to compare them with their department and everyone you can see.</p>
  }
  return (
    <div className="stats-grid">
      {sectionsOf(board, level).map(id => <Section key={id} id={id} board={board} levelName={levelName} include={include(id)} note={notes.get(id)} />)}
    </div>
  )
}

function UnivariateSummary({ result }: { result: Univariate }) {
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

function TestsTable({ tests, effect }: { tests?: Comparison["tests"]; effect?: Comparison["effect"] }) {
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

function ComparisonView({ result, valueLabel, minimum, plot, by = "group" }: { result: Comparison; valueLabel: string; minimum?: number | null; plot: Plot; by?: string }) {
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

/* ---------- Analyse: one or two variables ---------- */

function VariableSelect({ id, label, variables, value: key, onChange, empty, transform }: { id: string; label: string; variables: Variable[]; value: string; onChange: (key: string) => void; empty?: string; transform?: boolean }) {
  const groups = [...new Set(variables.map(v => v.group))]
  // A transformed variable is "log:citations" or "cross:faculty|position" (app/statistics.py, derive)
  const how = ["log", "z", "band", "cross"].find(t => key.startsWith(`${t}:`)) ?? ""
  const [value, other] = how ? key.slice(how.length + 1).split("|") : [key]
  const variable = variables.find(v => v.key === value)
  const others = variables.filter(v => v.kind === "category" && v.key !== value)
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="form-control" value={value} onChange={event => onChange(event.target.value)}>
        {empty && <option value="">{empty}</option>}
        {groups.map(g => <optgroup key={g} label={g}>{variables.filter(v => v.group === g).map(v => <option key={v.key} value={v.key}>{v.label}</option>)}</optgroup>)}
      </select>
      {transform && variable?.kind === "number" && (
        <select className="form-control stats-transform" aria-label={`Use ${variable.label} as`} value={how} onChange={event => onChange(event.target.value ? `${event.target.value}:${value}` : value)}>
          <option value="">As it is</option><option value="log">Log (for a few very high values)</option><option value="z">Standardized (distance from the average)</option><option value="band">Four bands</option>
        </select>
      )}
      {transform && variable?.kind === "category" && others.length > 0 && (
        <select className="form-control stats-transform" aria-label={`Cross ${variable.label} with`} value={other ?? ""} onChange={event => onChange(event.target.value ? `cross:${value}|${event.target.value}` : value)}>
          <option value="">On its own</option>{others.map(v => <option key={v.key} value={v.key}>Together with {v.label}</option>)}
        </select>
      )}
    </div>
  )
}

type Spec = AnalysisSource & { plot: Plot }
type ReportButtons = { onAdd: (spec: Spec, analysis: Analysis) => void; onRemove: (spec: Spec) => void; inReport: (spec: Spec) => boolean }

/** An analysis with its plot (which can be changed without working it out again) and "Add to report" */
function ResultCard({ spec, analysis, plots, onPlot, onAdd, onRemove, inReport, personId }: ReportButtons & {
  spec: Spec; analysis: Analysis; plots: Plot[]; onPlot: (plot: Plot) => void; personId?: string
}) {
  const included = inReport(spec)
  return (
    <section className="dashboard-card stats-wide" aria-labelledby="result-heading" aria-live="polite">
      <div className="stats-section-head">
        <h2 id="result-heading" className="stats-card-title">{analysisTitle(analysis)}</h2>
        <div className="stats-result-actions">
          {plots.length > 1 && (
            <select className="form-control" aria-label="Plot" value={spec.plot} onChange={event => onPlot(event.target.value as Plot)}>
              {plots.map(p => <option key={p} value={p}>{PLOT_LABELS[p]}</option>)}
            </select>
          )}
          <Button variant="outline" className="dashboard-button" onClick={() => (included ? onRemove(spec) : onAdd(spec, analysis))}>
            {included ? <><Minus />Remove from report</> : <><Plus />Add to report</>}
          </Button>
        </div>
      </div>
      <AnalysisResult analysis={analysis} plot={spec.plot} personId={personId} />
    </section>
  )
}

function Analyse({ orgId, set, level, variables, ...report }: ReportButtons & {
  orgId: string; set: EvaluationSet; level: Level; variables: Variable[]
}) {
  const [kind, setKind] = useState<"univariate" | "bivariate" | "multivariate">("univariate")
  const [several, setSeveral] = useState<SeveralChoice>({ method: "correlation", variables: [], outcome: "score", clusters: null, impute: false })
  const [x, setX] = useState("score")
  const [y, setY] = useState("department")
  const [plot, setPlot] = useState<Plot | "">("")
  const [result, setResult] = useState<{ spec: Spec; analysis: Analysis } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState("")
  const byKey = useMemo(() => new Map(variables.map(v => [v.key, v])), [variables])
  const kindOf = (key: string) => key.startsWith("band:") || key.startsWith("cross:") ? { kind: "category" as const }
    : key.startsWith("log:") || key.startsWith("z:") ? { kind: "number" as const } : byKey.get(key)
  const plots = kind === "multivariate" ? METHOD_PLOTS[several.method] : plotsFor(kindOf(x), kind === "bivariate" ? kindOf(y) : undefined)
  const chosenPlot = plot && plots.includes(plot) ? plot : plots[0]

  const run = async () => {
    setRunning(true)
    setError("")
    try {
      const spec: Spec = kind === "multivariate"
        ? {
          kind, x: several.method, plot: chosenPlot, impute: several.impute, variables: plainVariables(several, variables),
          y: several.method === "regression" || several.method === "anova" ? several.outcome : null,
          clusters: several.method === "clusters" ? several.clusters : null,
        }
        : { kind, x, y: kind === "bivariate" ? y : null, plot: chosenPlot }
      setResult({ spec, analysis: await statisticsApi.analyze(orgId, set, level, spec) })
    } catch (cause) {
      setError(message(cause, "The analysis couldn't be run."))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="stats-grid">
      <section className="dashboard-card stats-wide" aria-labelledby="analyse-heading">
        <h2 id="analyse-heading" className="stats-card-title">Analyse</h2>
        <div className="stats-kind" role="radiogroup" aria-label="Kind of analysis">
          {([["univariate", "One variable", "Centre, spread, shape and outliers"], ["bivariate", "Two variables", "Relationships, group differences and links"], ["multivariate", "Several variables", "What explains a score, patterns, similar people"]] as const).map(([value, title, hint]) => (
            <label key={value} className="stats-kind-option">
              <input type="radio" name="stats-kind" checked={kind === value} onChange={() => { setKind(value); setResult(null) }} />
              <span><span className="stats-kind-title">{title}</span><small>{hint}</small></span>
            </label>
          ))}
        </div>
        {kind === "multivariate" ? <SeveralForm choice={several} variables={variables} onChange={next => { setSeveral(next); setResult(null) }} /> : <>
        <div className="stats-set-fields">
          <VariableSelect id="stats-x" label={kind === "bivariate" ? "First variable" : "Variable"} transform variables={variables} value={x} onChange={key => { setX(key); setResult(null) }} />
          {kind === "bivariate" && <VariableSelect id="stats-y" label="Second variable" transform variables={variables.filter(v => v.key !== x)} value={y} onChange={key => { setY(key); setResult(null) }} />}
        </div>
        {[x, ...(kind === "bivariate" ? [y] : [])].flatMap(key => byKey.get(key) ?? []).map(v => <p key={v.key} className="field-hint">{v.label}: {v.note ? `${v.note}. ` : ""}Comes from {v.source}.</p>)}
        </>}
        <div><Button className="dashboard-button" disabled={running || (kind === "bivariate" && (!y || y === x)) || (kind === "multivariate" && plainVariables(several, variables).length === 0)} onClick={() => void run()}><Play />{running ? "Working it out…" : "Run analysis"}</Button></div>
        {error && <p className="form-error-summary" role="alert">{error}</p>}
      </section>
      {result && <ResultCard {...report} spec={result.spec} analysis={result.analysis} plots={plots}
        onPlot={next => { setPlot(next); setResult({ ...result, spec: { ...result.spec, plot: next } }) }} />}
    </div>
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

function AnalysisResult({ analysis, plot, personId }: { analysis: Analysis; plot: Plot; personId?: string }) {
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

/* ---------- Compare periods: the same people before and now ---------- */

function ComparePeriods({ orgId, set, level, variables, sets, personId, ...report }: ReportButtons & {
  orgId: string; set: EvaluationSet; level: Level; variables: Variable[]; sets: SetChoice[]; personId: string
}) {
  const others = sets.filter(s => s.period.id !== set.period_id)
  const sameForm = (s: SetChoice) => s.forms.find(f => f.form_ref === set.form_ref)
  const [periodId, setPeriodId] = useState("")
  const [formRef, setFormRef] = useState("")
  const [measure, setMeasure] = useState("score")
  const [plot, setPlot] = useState<Plot>("slope")
  const [result, setResult] = useState<{ spec: Spec; analysis: Analysis } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState("")
  const other = others.find(s => s.period.id === periodId) ?? others.find(sameForm) ?? others[0]
  const form = other?.forms.find(f => f.form_ref === formRef) ?? (other && sameForm(other)) ?? other?.forms[0]

  if (!other || !form) return <p className="stats-muted">There's only one period with evaluations so far. Once there's a second, the two can be compared here.</p>

  const run = async () => {
    setRunning(true)
    setError("")
    try {
      const spec: Spec = { kind: "periods", x: measure, y: null, other_period_id: other.period.id, other_form_ref: form.form_ref, plot }
      setResult({ spec, analysis: await statisticsApi.analyze(orgId, set, level, spec) })
    } catch (cause) {
      setResult(null)
      setError(message(cause, "The periods couldn't be compared."))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="stats-grid">
      <section className="dashboard-card stats-wide" aria-labelledby="periods-heading">
        <h2 id="periods-heading" className="stats-card-title">Compare periods</h2>
        <p className="stats-muted">See what changed for the same people between the period chosen above and another one.</p>
        <div className="stats-set-fields">
          <div className="form-field">
            <label htmlFor="stats-other-period">Compare with</label>
            <select id="stats-other-period" className="form-control" value={other.period.id} onChange={event => { setPeriodId(event.target.value); setFormRef(""); setResult(null) }}>
              {others.map(s => <option key={s.period.id} value={s.period.id}>{s.period.name}</option>)}
            </select>
          </div>
          {other.forms.length > 1 && (
            <div className="form-field">
              <label htmlFor="stats-other-form">Its form</label>
              <select id="stats-other-form" className="form-control" value={form.form_ref} onChange={event => { setFormRef(event.target.value); setResult(null) }}>
                {other.forms.map(f => <option key={f.form_ref} value={f.form_ref}>{f.name.en}</option>)}
              </select>
            </div>
          )}
          <VariableSelect id="stats-measure" label="Value to compare" variables={variables.filter(v => v.kind === "number")} value={measure} onChange={key => { setMeasure(key); setResult(null) }} />
        </div>
        <div><Button className="dashboard-button" disabled={running} onClick={() => void run()}><Play />{running ? "Working it out…" : "Compare"}</Button></div>
        {error && <p className="form-error-summary" role="alert">{error}</p>}
      </section>
      {result && <ResultCard {...report} spec={result.spec} analysis={result.analysis} plots={PERIOD_PLOTS} personId={personId}
        onPlot={next => { setPlot(next); setResult({ ...result, spec: { ...result.spec, plot: next } }) }} />}
    </div>
  )
}

/* ---------- Data: what the statistics are made of ---------- */

function DataView({ orgId, set, levelName }: { orgId: string; set: EvaluationSet; levelName: string }) {
  const [data, setData] = useState<DatasetOut | null>(null)
  const [error, setError] = useState("")
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let cancelled = false
    statisticsApi.dataset(orgId, set)
      .then(result => { if (!cancelled) setData(result) })
      .catch(cause => { if (!cancelled) setError(message(cause, "The data couldn't be loaded.")) })
    return () => { cancelled = true }
  }, [orgId, set])

  if (error) return <p className="form-error-summary" role="alert">{error}</p>
  if (!data) return <p role="status">Loading the data…</p>
  const o = data.overview
  const shown = data.variables.filter(v => v.kind === "number").slice(0, 8)

  const download = async () => {
    setDownloading(true)
    try {
      const { default: writeExcelFile } = await import("write-excel-file/browser")
      const header = ["Name", "Email", ...data.variables.map(v => v.label)].map(value => ({ value, fontWeight: "bold" as const }))
      const rows = data.rows.map(r => [r.name, r.email, ...data.variables.map(v => r[v.key] ?? null)])
      const name = `PEA statistics - ${data.period.name} - ${levelName || "Everyone"}`.replace(/[\\/:*?"<>|]+/g, "_")
      await writeExcelFile([
        { sheet: "Data", data: [header, ...rows], stickyRowsCount: 1, columns: header.map((_, i) => ({ width: i < 2 ? 28 : 16 })) },
        { sheet: "About", data: [[`Period: ${data.period.name}; form: ${data.form_name?.en ?? ""}`], [`People: ${levelName || "Everyone"} (${data.rows.length})`], [`Downloaded from PEA on ${new Date().toLocaleString("en-GB")}.`], ...data.variables.filter(v => v.note).map(v => [`${v.label}: ${v.note}`]), ["Contains personal data from PEA. Keep it safe and delete it when it's no longer needed."]], columns: [{ width: 120 }] },
      ]).toFile(`${name}.xlsx`)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="stats-grid">
      <div className="stats-kpis stats-wide">
        <Kpi label="People (rows)" value={String(o.rows)} />
        <Kpi label="Variables" value={String(o.variables)} note={`${o.numbers} numbers, ${o.categories} categories`} />
        <Kpi label="Groups under 5 people" value={String(o.groups.filter(g => g.small).length)} note="Treat their figures with care" />
      </div>
      <section className="dashboard-card" aria-labelledby="missing-heading">
        <h2 id="missing-heading" className="stats-card-title">Missing values</h2>
        <TableWrap label="Missing values">
          <table className="data-table stats-table">
            <thead><tr><th scope="col">Variable</th><th scope="col">Missing</th><th scope="col">%</th></tr></thead>
            <tbody>{o.missing.filter(m => m.missing > 0).map(m => <tr key={m.key}><th scope="row">{m.label}</th><td>{m.missing}</td><td>{fmt(m.percent, 0)}%</td></tr>)}</tbody>
          </table>
        </TableWrap>
        {o.missing_by_department.filter(m => m.uneven).map(m => (
          <p key={m.key} className="stats-warnings">{m.label} is missing more in some departments ({m.cells.filter(c => c.missing).map(c => `${c.department} ${c.missing} of ${c.people}`).join(", ")}): comparing departments on it may be unfair.</p>
        ))}
        <p className="stats-muted">A form not submitted yet has no scores, and a final score exists only once a form is approved: missing, not zero.</p>
      </section>
      <section className="dashboard-card" aria-labelledby="groups-size-heading">
        <h2 id="groups-size-heading" className="stats-card-title">Group sizes</h2>
        <TableWrap label="Group sizes">
          <table className="data-table stats-table">
            <thead><tr><th scope="col">Department</th><th scope="col">People</th><th scope="col">Not submitted</th></tr></thead>
            <tbody>{o.groups.map(g => <tr key={g.department}><th scope="row">{g.department}{g.small ? " (small)" : ""}</th><td>{g.people}</td><td>{g.not_submitted}</td></tr>)}</tbody>
          </table>
        </TableWrap>
      </section>
      {o.missing_by_department.length > 0 && (
        <section className="dashboard-card stats-wide" aria-labelledby="missing-map-heading">
          <h2 id="missing-map-heading" className="stats-card-title">Where values are missing</h2>
          <TableWrap label="Missing values by department">
            <table className="data-table stats-table">
              <thead><tr><th scope="col">Variable</th>{o.missing_by_department[0].cells.map(c => <th key={c.department} scope="col">{c.department}</th>)}</tr></thead>
              <tbody>{o.missing_by_department.map(m => <tr key={m.key}><th scope="row">{m.label}</th>{m.cells.map(c => <td key={c.department} style={{ background: c.missing ? `color-mix(in srgb, var(--warning) ${Math.round(8 + (37 * c.missing) / c.people)}%, var(--card))` : undefined }}>{c.missing} of {c.people}</td>)}</tr>)}</tbody>
            </table>
          </TableWrap>
        </section>
      )}
      <section className="dashboard-card stats-wide" aria-labelledby="duplicates-heading">
        <h2 id="duplicates-heading" className="stats-card-title">Possible duplicates</h2>
        {o.duplicates.dois.length + o.duplicates.names.length === 0 && <p className="stats-muted">None found: no article is entered twice in one form, and no two accounts have the same name.</p>}
        {o.duplicates.dois.length > 0 && <><p>The same article more than once in one form:</p><ul className="stats-list">{o.duplicates.dois.map(d => <li key={d.name + d.doi}>{d.name}: {d.doi} ({d.times} times)</li>)}</ul></>}
        {o.duplicates.names.length > 0 && <><p>Accounts with the same name (they may be different people):</p><ul className="stats-list">{o.duplicates.names.map(d => <li key={d.email}>{d.name} ({d.email})</li>)}</ul></>}
        <p className="stats-muted">Nothing is removed. Co-authors entering the same article is fine, so it isn't listed.</p>
      </section>
      <section className="dashboard-card stats-wide" aria-labelledby="rows-heading">
        <div className="card-heading">
          <h2 id="rows-heading" className="stats-card-title">The rows</h2>
          <Button variant="outline" className="dashboard-button" disabled={downloading} onClick={() => void download()}><Download />{downloading ? "Preparing…" : "Download data (Excel)"}</Button>
        </div>
        <TableWrap label="The rows">
          <table className="data-table stats-table">
            <thead><tr><th scope="col">Name</th><th scope="col">Department</th><th scope="col">Status</th>{shown.map(v => <th key={v.key} scope="col">{v.label}</th>)}</tr></thead>
            <tbody>{data.rows.slice(0, 200).map(r => <tr key={r.person_id}><th scope="row">{r.name}</th><td>{r.department}</td><td>{r.status}</td>{shown.map(v => <td key={v.key}>{fmt(r[v.key] as number | null)}</td>)}</tr>)}</tbody>
          </table>
        </TableWrap>
        {data.rows.length > 200 && <p className="stats-muted">The first 200 of {data.rows.length} rows; the download has them all.</p>}
        <p className="stats-muted">Opening this view and downloading are kept in the audit log, since the rows name people.</p>
      </section>
    </div>
  )
}

/* ---------- The printed report (PDF) ---------- */

/**
 * The report as it's printed to PDF: a cover, then the chosen sections and analyses, in the light colours whatever
 * the theme. Laid out off screen at paper width (so the charts are drawn for the page), and the only thing printed.
 */
function StatisticsReport({ meta, board, level, levelName, parts }: {
  meta: ReportMeta; board: Dashboard; level: Level; levelName: string; parts: ReportPart[]
}) {
  return (
    <div className="stats-report" aria-hidden="true">
      <header className="stats-report-cover">
        <p className="stats-report-org">Personnel Evaluation · PEA</p>
        <h1>Statistics report</h1>
        <dl>
          {meta.board && <div><dt>Board</dt><dd>{meta.board}</dd></div>}
          <div><dt>Period</dt><dd>{meta.period}</dd></div>
          <div><dt>Form</dt><dd>{meta.form}</dd></div>
          <div><dt>Which forms count</dt><dd>{meta.include}</dd></div>
          <div><dt>People</dt><dd>{meta.level}</dd></div>
          <div><dt>Downloaded</dt><dd>{new Date().toLocaleString("en-GB")} by {meta.downloadedBy}</dd></div>
        </dl>
        <p className="stats-muted">Only submitted forms have scores; drafts stay private. Tests are chosen by whether the values look normal; p &lt; 0.05 is read as unlikely to be chance, and a relationship isn't a cause. Contains personal data: keep it safe and delete it when it's no longer needed.</p>
      </header>
      <div className="stats-grid">
        {parts.map(part => part.type === "section"
          ? (level !== "person" || board.person) && <Section key={part.id} id={part.id} board={board} levelName={levelName} prefix="report-" note={part.note} />
          : (
            <section key={`analysis-${part.number}`} className="dashboard-card stats-section stats-wide" aria-labelledby={`report-analysis-${part.number}`}>
              <h2 id={`report-analysis-${part.number}`} className="stats-card-title">Analysis {part.number}: {analysisTitle(part.analysis)}</h2>
              {part.note && <p className="stats-note">{part.note}</p>}
              <AnalysisResult analysis={part.analysis} plot={part.plot as Plot} />
            </section>
          ))}
      </div>
    </div>
  )
}
