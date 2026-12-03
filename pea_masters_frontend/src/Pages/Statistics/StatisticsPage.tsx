import { msg, useT } from "@/lib/i18n"
import { useEffect, useMemo, useRef, useState } from "react"
import { useBlocker, useSearchParams } from "react-router"
import { Download, Minus, Play, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceLayout } from "@/components/layout/WorkspaceLayout"
import { ApiError } from "@/lib/api"
import { peopleOrganizations, useSession } from "@/lib/auth"
import { useLanguage } from "@/lib/language-context"
import { localName, structureApi, type Unit } from "@/lib/people"
import { METHOD_PLOTS, PERIOD_PLOTS, PLOT_LABELS, plotsFor, variableKind, type Plot } from "@/lib/plots"
import type { Shown } from "@/lib/report-excel"
import { analysisVisual, sectionVisual } from "@/lib/report-model"
import { reportsApi, type Report, type ReportBrief } from "@/lib/reports"
import { plainVariables, type SeveralChoice } from "@/lib/several"
import {
  fmt, statisticsApi, type Analysis, type AnalysisSource, type Dashboard, type DatasetOut, type EvaluationSet, type Include, type Level,
  type SetChoice, type Variable,
} from "@/lib/statistics"
import { analysisTitle } from "@/lib/statistics-report"
import { ConfirmDialog } from "@/Pages/CvBuilder/cv-ui"
import { ReportTab } from "./ReportTab"
import { useReportDraft, type ReportDraft, type SetFields } from "./report-draft"
import { InWords } from "./InGeorgian"
import { AnalysisResult } from "./Results"
import { Kpi, Section, TableWrap } from "./Sections"
import { SeveralForm } from "./SeveralForm"
import { WebOfScience } from "./WebOfScience"
import { Names, useGroupWords, useWords } from "./words"
import { sectionsOf } from "./level-sections"
import "@/components/forms/forms.css"
import "./StatisticsPage.css"

const INCLUDE: { value: Include; label: string; hint: string }[] = [
  { value: "submitted", label: msg("Submitted forms"), hint: msg("Everything sent to a coordinator, reviewed or not") },
  { value: "approved", label: msg("Approved forms only"), hint: msg("Final results") },
  { value: "sent", label: msg("Every form sent"), hint: msg("Also forms not submitted yet (they have no scores)") },
]

const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)

type Tab = "overview" | "analyse" | "periods" | "data" | "report"

/** Administration → Statistics: Admins see the whole organization, Coordinators the Researchers they coordinate */
export function StatisticsPage() {
  const t = useT()
  const g = useWords()
  const session = useSession()
  const { language } = useLanguage()
  const [params, setParams] = useSearchParams()
  const [asked] = useState(() => params.get("report")) // a link to a report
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
  const [tab, setTab] = useState<Tab>("overview")
  const [wos, setWos] = useState({ round: 0, note: "" }) // new Web of Science numbers: everything's worked out anew
  // The report being made (report-draft.ts), and the saved ones
  const draft = useReportDraft()
  const [reports, setReports] = useState<ReportBrief[]>([])
  const [opening, setOpening] = useState<string | null>(null) // waiting for "leave without saving?"; "" is a new one

  /** Opening a report sets everything it keeps; the figures are worked out for whoever opens it */
  const show = (report: Report) => {
    const d = report.definition
    setPeriodId(d.period_id ?? "")
    setFormRef(d.form_ref ?? "")
    setInclude(d.include)
    setLevel(d.level)
    if (d.level === "faculty") setFacultyId(d.unit_id ?? "")
    if (d.level === "department") setDepartmentId(d.unit_id ?? "")
    setPersonId(d.person_id ?? "")
    draft.open(report)
    setTab("report")
  }
  const showLinked = useRef(show)

  useEffect(() => {
    if (!org) return
    let cancelled = false
    Promise.all([statisticsApi.sets(org.id), structureApi.list(org.id), reportsApi.list(org.id), asked ? reportsApi.get(org.id, asked).catch(() => null) : null]).then(([found, structure, saved, linked]) => {
      if (cancelled) return
      setSets(found)
      setUnits(structure)
      setReports(saved)
      setLoadError(asked && !linked ? msg("That report isn't available: it may have been deleted or taken back.") : "")
      if (linked) showLinked.current(linked)
    }).catch(cause => { if (!cancelled) setLoadError(message(cause, msg("Statistics couldn't be loaded."))) })
    return () => { cancelled = true }
  }, [org, asked])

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
  const levelName = shownLevel === "university" ? msg("Everyone") : shownLevel === "faculty" ? (faculty ? localName(faculty.name, language) : "")
    : shownLevel === "department" ? (isAdmin ? (department ? localName(department.name, language) : "") : msg("Your researchers")) : ""

  const fields: SetFields = {
    period_id: choice?.period.id ?? null, form_ref: form?.form_ref ?? null, include, level: shownLevel,
    unit_id: unitIds[0] ?? null, person_id: shownLevel === "person" ? personId || null : null,
  }
  const dirty = draft.dirty(fields)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname)

  const openReport = async (id: string) => {
    setOpening(null)
    if (!id) {
      draft.fresh()
      setTab("report")
      setParams({}, { replace: true })
      return
    }
    try {
      show(await reportsApi.get(org!.id, id))
      setLoadError("")
      setParams({ report: id }, { replace: true })
    } catch (cause) {
      setLoadError(message(cause, msg("The report couldn't be opened.")))
    }
  }
  const keepReport = (report: Report) => {
    setReports(current => [report, ...current.filter(r => r.id !== report.id)])
    setParams({ report: report.id }, { replace: true })
  }
  const own = reports.filter(r => r.mine), others = reports.filter(r => !r.mine)

  return (
    <WorkspaceLayout breadcrumb={[{ label: t("Statistics") }]}>
      {() => (
        <div className="dashboard-content statistics-page">
          <div className="page-heading">
            <div>
              <h1>{t("Statistics")}</h1>
              <p>{isAdmin ? t("Evaluation results across the university: by faculty, department and person.") : t("Evaluation results of the researchers you coordinate.")}</p>
            </div>
            <div className="page-actions">
              {organizations.length > 1 && (
                <select className="form-control org-select" aria-label={t("Organization")} value={org?.id} onChange={event => { setSets(null); setReports([]); draft.fresh(); setOrgId(event.target.value) }}>
                  {organizations.map(item => <option key={item.id} value={item.id}>{localName(item.name, language)}</option>)}
                </select>
              )}
              {(reports.length > 0 || draft.visuals.length > 0) && (
                <select className="form-control report-picker" aria-label={t("Open a report")} value={draft.report?.id ?? ""} onChange={event => { if (dirty) setOpening(event.target.value); else void openReport(event.target.value) }}>
                  <option value="">{t("New report")}</option>
                  {own.length > 0 && <optgroup label={t("Your reports")}>{own.map(r => <option key={r.id} value={r.id}>{r.published_at ? t("{name} (published)", { name: r.name }) : r.name}</option>)}</optgroup>}
                  {others.length > 0 && <optgroup label={t("Published by others")}>{others.map(r => <option key={r.id} value={r.id}>{r.name} · {r.owner_name}</option>)}</optgroup>}
                </select>
              )}
            </div>
          </div>

          {loadError && <p className="form-error-summary" role="alert">{t(loadError)}</p>}
          {sets === null && !loadError && <p role="status">{t("Loading…")}</p>}
          {sets?.length === 0 && (
            <section className="dashboard-card"><h2 className="stats-empty">{t("No evaluations yet")}</h2><p className="stats-muted">{t("Statistics appear once forms have been sent for an evaluation period (Administration → Evaluations).")}</p></section>
          )}

          {choice && form && evaluationSet && (
            <>
              <section className="dashboard-card stats-set" aria-labelledby="set-heading">
                <h2 id="set-heading" className="stats-card-title">{t("Evaluation set")}</h2>
                {draft.report?.definition.period_id && !sets!.some(s => s.period.id === draft.report!.definition.period_id) && (
                  <p className="stats-muted" role="status">{t("This report's period isn't available, so the latest is shown.")}</p>
                )}
                <div className="stats-set-fields">
                  <div className="form-field">
                    <label htmlFor="stats-period">{t("Period")}</label>
                    <select id="stats-period" className="form-control" value={choice.period.id} onChange={event => { setPeriodId(event.target.value); setFormRef(""); setPersonId("") }}>
                      {sets!.map(s => <option key={s.period.id} value={s.period.id}>{s.period.name}</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="stats-form">{t("Form")}</label>
                    <select id="stats-form" className="form-control" value={form.form_ref} onChange={event => { setFormRef(event.target.value); setPersonId("") }}>
                      {choice.forms.map(f => <option key={f.form_ref} value={f.form_ref}>{t("{form} ({submitted} of {sent} submitted)", { form: localName(f.name, language), submitted: f.submitted, sent: f.sent })}</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="stats-include">{t("Which forms count")}</label>
                    <select id="stats-include" className="form-control" aria-describedby="stats-include-hint" value={include} onChange={event => setInclude(event.target.value as Include)}>
                      {INCLUDE.map(option => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
                    </select>
                    <p id="stats-include-hint" className="field-hint">{t(INCLUDE.find(o => o.value === include)?.hint ?? "")}</p>
                  </div>
                </div>

                <div className="stats-levels" role="tablist" aria-label={t("Level")}>
                  {levels.map(value => (
                    <button key={value} type="button" role="tab" aria-selected={shownLevel === value} className="stats-level" onClick={() => setLevel(value)}>
                      {value === "university" ? g("University") : value === "faculty" ? t("Faculty") : value === "department" ? (isAdmin ? t("Department") : t("My researchers")) : t("Person")}
                    </button>
                  ))}
                </div>
                {shownLevel === "faculty" && (
                  <div className="form-field stats-unit">
                    <label htmlFor="stats-faculty">{t("Faculty")}</label>
                    <select id="stats-faculty" className="form-control" value={faculty?.id ?? ""} onChange={event => setFacultyId(event.target.value)}>
                      {faculties.map(u => <option key={u.id} value={u.id}>{localName(u.name, language)}</option>)}
                    </select>
                  </div>
                )}
                {shownLevel === "department" && isAdmin && (
                  <div className="form-field stats-unit">
                    <label htmlFor="stats-department">{t("Department")}</label>
                    <select id="stats-department" className="form-control" value={department?.id ?? ""} onChange={event => setDepartmentId(event.target.value)}>
                      {units.filter(u => u.kind === "department").map(u => <option key={u.id} value={u.id}>{localName(u.name, language)}</option>)}
                    </select>
                  </div>
                )}
              </section>

              <StatisticsBody key={JSON.stringify([org!.id, evaluationSet, shownLevel, personId, wos.round])} orgId={org!.id} set={evaluationSet}
                level={shownLevel} levelName={levelName} personId={personId} onPerson={setPersonId}
                periodName={choice.period.name} formName={form.name.en} sets={sets!} tab={tab} onTab={value => { setTab(value); setWos(w => ({ ...w, note: "" })) }} wosNote={wos.note} onWos={note => setWos(w => ({ round: w.round + 1, note }))}
                draft={draft} fields={fields} dirty={dirty} onReports={keepReport} onDeleted={id => {
                  setReports(current => current.filter(r => r.id !== id))
                  draft.fresh()
                  setParams({}, { replace: true })
                }} />
            </>
          )}
          <ConfirmDialog open={opening !== null} title={t("Leave this report without saving?")} confirmLabel={t("Don't save")} cancelLabel={t("Stay")} danger description={t("Its changes aren't saved.")} onCancel={() => setOpening(null)} onConfirm={() => void openReport(opening ?? "")} />
          <ConfirmDialog open={blocker.state === "blocked"} title={t("Leave without saving?")} confirmLabel={t("Leave")} cancelLabel={t("Stay")} danger description={t("Your report has changes that aren't saved.")} onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
        </div>
      )}
    </WorkspaceLayout>
  )
}

/** What an analysis is worked out from, as text (the plot only changes how it's drawn) */
const analysisKey = (item: AnalysisSource) => JSON.stringify(
  [item.kind, item.x, item.y ?? null, item.other_period_id ?? null, item.other_form_ref ?? null,
    ...(item.kind === "multivariate" ? [item.variables ?? [], item.clusters ?? null, item.impute ?? false] : [])])

/** The figures for one evaluation set and level; remounted (fresh state) whenever either changes */
/** Loads the figures; what is under it knows the Georgian names in them */
function StatisticsBody({ orgId, set, level, levelName, personId, onPerson, periodName, formName, sets, tab, onTab, wosNote, onWos, draft, fields, dirty, onReports, onDeleted }: {
  orgId: string; set: EvaluationSet; level: Level; levelName: string; personId: string; onPerson: (id: string) => void
  periodName: string; formName: string; sets: SetChoice[]; tab: Tab; onTab: (tab: Tab) => void
  wosNote: string; onWos: (note: string) => void
  draft: ReportDraft; fields: SetFields; dirty: boolean; onReports: (report: Report) => void; onDeleted: (id: string) => void
}) {
  const t = useT()
  const [board, setBoard] = useState<Dashboard | null>(null)
  const g = useWords(board?.names_ka)
  const [error, setError] = useState("")
  // The rows name people, so they're only loaded (and audited) once they're needed
  const [data, setData] = useState<DatasetOut | null>(null)
  const [dataError, setDataError] = useState("")
  const needsRows = tab === "data" || tab === "report"
  // What the server works out for the report's blocks, each once for this set
  const [answers, setAnswers] = useState<Record<string, Shown>>({})
  const asked = useRef(new Map<string, Promise<Shown>>())
  const [notice, setNotice] = useState("")

  useEffect(() => {
    let cancelled = false
    statisticsApi.dashboard(orgId, set, level, level === "person" ? personId || undefined : undefined)
      .then(result => { if (!cancelled) setBoard(result) })
      .catch(cause => { if (!cancelled) setError(message(cause, msg("The statistics couldn't be worked out."))) })
    return () => { cancelled = true }
  }, [orgId, set, level, personId])

  const loaded = data !== null
  useEffect(() => {
    if (!needsRows || loaded) return
    let cancelled = false
    statisticsApi.dataset(orgId, set)
      .then(result => { if (!cancelled) setData(result) })
      .catch(cause => { if (!cancelled) setDataError(message(cause, msg("The data couldn't be loaded."))) })
    return () => { cancelled = true }
  }, [needsRows, loaded, orgId, set])

  if (error) return <p className="form-error-summary" role="alert">{t(error)}</p>
  if (!board) return <p role="status">{t("Working out the statistics…")}</p>

  const ask = (key: string): Promise<Shown> => {
    const known = asked.current.get(key)
    if (known) return known
    const parts = JSON.parse(key) as ["analysis", AnalysisSource, string[] | null] | ["section", string[]]
    const answer: Promise<Shown> = (parts[0] === "analysis"
      ? statisticsApi.analyze(orgId, { ...set, ...(parts[2] ? { person_ids: parts[2] } : {}) }, level, parts[1]).then(analysis => ({ analysis }))
      : statisticsApi.dashboard(orgId, { ...set, person_ids: parts[1] }, level, level === "person" ? personId || undefined : undefined).then(dashboard => ({ dashboard }))
    ).catch(cause => ({ error: message(cause, msg("This couldn't be worked out.")) }))
    asked.current.set(key, answer)
    void answer.then(result => setAnswers(current => ({ ...current, [key]: result })))
    return answer
  }

  const sections = sectionsOf(board, level)
  const takeOut = (gone: (v: ReportDraft["visuals"][number]) => boolean) => draft.change({ pages: draft.doc.pages.map(p => ({ ...p, visuals: p.visuals.filter(v => !gone(v)) })) })
  const add = (made: ReportDraft["visuals"][number], name: string) => {
    if (draft.full) { setNotice(t("This page of the report is full. Add another page in Report.")); return }
    draft.add([made])
    setNotice(t("{name} is in the report.", { name }))
  }
  const isSpec = (v: ReportDraft["visuals"][number], spec: Spec) => Boolean(v.source) && analysisKey(v.source!) === analysisKey(spec) && v.plot === spec.plot
  const buttons: ReportButtons = {
    inReport: spec => draft.visuals.some(v => isSpec(v, spec)),
    onRemove: spec => { takeOut(v => isSpec(v, spec)); setNotice("") },
    onAdd: (spec, analysis) => {
      const { plot, ...source } = spec
      const made = analysisVisual(source, plot)
      // What it found goes along, so it isn't worked out twice
      const key = JSON.stringify(["analysis", made.source, null])
      asked.current.set(key, Promise.resolve({ analysis }))
      setAnswers(current => ({ ...current, [key]: { analysis } }))
      add(made, g(analysisTitle(analysis)))
    },
  }
  const sectionButton = (id: string) => ({
    included: draft.visuals.some(v => v.section === id),
    onToggle: () => {
      if (draft.visuals.some(v => v.section === id)) { takeOut(v => v.section === id); setNotice("") } else add(sectionVisual(id), t("The section"))
    },
  })
  const count = draft.visuals.length

  return (
    <Names value={board.names_ka}>
    <div className="stats-body">
      {level === "person" && (
        <div className="form-field stats-person">
          <label htmlFor="stats-person">{t("Person")}</label>
          <select id="stats-person" className="form-control" value={personId} onChange={event => onPerson(event.target.value)}>
            <option value="">{t("Choose a person…")}</option>
            {board.people.map(p => <option key={p.id} value={p.id}>{p.name} ({g(p.department)})</option>)}
          </select>
        </div>
      )}
      <div className="stats-tabs" role="tablist" aria-label={t("View")}>
        {([["overview", t("Overview")], ["analyse", t("Analyse")], ["periods", t("Compare periods")], ["data", t("Data")], ["report", count ? t("Report ({n})", { n: count }) : t("Report")]] as [Tab, string][]).map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} className="stats-tab" onClick={() => { setNotice(""); onTab(value) }}>{label}</button>
        ))}
      </div>
      <p className="stats-notice" role="status" hidden={tab === "report"}>{notice && tab !== "report" && <>{notice} <button type="button" className="text-action" onClick={() => { setNotice(""); onTab("report") }}>{t("Open the report")}</button></>}</p>
      {tab !== "overview" && <WebOfScience orgId={orgId} set={set} status={board.web_of_science} note={wosNote} onDone={onWos} />}
      {tab === "overview" && (level === "person" && (!personId || !board.person)
        ? <p className="stats-muted">{t("Choose a person to compare them with their department and everyone you can see.")}</p>
        : <div className="stats-grid">{sections.map(id => <Section key={id} id={id} board={board} levelName={levelName} report={sectionButton(id)} />)}</div>)}
      {tab === "analyse" && <Analyse orgId={orgId} set={set} level={level} variables={board.variables} {...buttons} />}
      {tab === "periods" && <ComparePeriods orgId={orgId} set={set} level={level} variables={board.variables} sets={sets} personId={level === "person" ? personId : ""} {...buttons} />}
      {tab === "data" && <DataView data={data} error={dataError} levelName={levelName} />}
      {tab === "report" && <ReportTab key={draft.opened} orgId={orgId} set={set} level={level} levelName={levelName} personId={level === "person" ? personId : ""} board={board} sections={sections} data={data} dataError={dataError}
        sets={sets} draft={draft} fields={fields} dirty={dirty} answers={answers} ask={ask} periodName={periodName} formName={formName} onReports={onReports} onDeleted={onDeleted} />}
    </div>
    </Names>
  )
}

/* ---------- Analyse: one or two variables ---------- */

function VariableSelect({ id, label, variables, value: key, onChange, empty, transform }: { id: string; label: string; variables: Variable[]; value: string; onChange: (key: string) => void; empty?: string; transform?: boolean }) {
  const t = useT()
  const g = useWords()
  const groupWord = useGroupWords()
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
        {groups.map(group => <optgroup key={group} label={groupWord(group)}>{variables.filter(v => v.group === group).map(v => <option key={v.key} value={v.key}>{g(v.label)}</option>)}</optgroup>)}
      </select>
      {transform && variable?.kind === "number" && (
        <select className="form-control stats-transform" aria-label={t("Use {label} as", { label: g(variable.label) })} value={how} onChange={event => onChange(event.target.value ? `${event.target.value}:${value}` : value)}>
          <option value="">{t("As it is")}</option><option value="log">{t("Log (for a few very high values)")}</option><option value="z">{t("Standardized (distance from the average)")}</option><option value="band">{t("Four bands")}</option>
        </select>
      )}
      {transform && variable?.kind === "category" && others.length > 0 && (
        <select className="form-control stats-transform" aria-label={t("Cross {label} with", { label: g(variable.label) })} value={other ?? ""} onChange={event => onChange(event.target.value ? `cross:${value}|${event.target.value}` : value)}>
          <option value="">{t("On its own")}</option>{others.map(v => <option key={v.key} value={v.key}>{t("Together with {label}", { label: g(v.label) })}</option>)}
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
  const t = useT()
  const g = useWords()
  const included = inReport(spec)
  return (
    <section className="dashboard-card stats-wide" aria-labelledby="result-heading" aria-live="polite">
      <div className="stats-section-head">
        <h2 id="result-heading" className="stats-card-title">{g(analysisTitle(analysis))}</h2>
        <div className="stats-result-actions">
          {plots.length > 1 && (
            <select className="form-control" aria-label={t("Plot")} value={spec.plot} onChange={event => onPlot(event.target.value as Plot)}>
              {plots.map(p => <option key={p} value={p}>{t(PLOT_LABELS[p])}</option>)}
            </select>
          )}
          <Button variant="outline" className="dashboard-button" onClick={() => (included ? onRemove(spec) : onAdd(spec, analysis))}>
            {included ? <><Minus />{t("Remove from report")}</> : <><Plus />{t("Add to report")}</>}
          </Button>
        </div>
      </div>
      <InWords><AnalysisResult analysis={analysis} plot={spec.plot} personId={personId} /></InWords>
    </section>
  )
}

function Analyse({ orgId, set, level, variables, ...report }: ReportButtons & {
  orgId: string; set: EvaluationSet; level: Level; variables: Variable[]
}) {
  const t = useT()
  const g = useWords()
  const [kind, setKind] = useState<"univariate" | "bivariate" | "multivariate">("univariate")
  const [several, setSeveral] = useState<SeveralChoice>({ method: "correlation", variables: [], outcome: "score", clusters: null, impute: false })
  const [x, setX] = useState("score")
  const [y, setY] = useState("department")
  const [plot, setPlot] = useState<Plot | "">("")
  const [result, setResult] = useState<{ spec: Spec; analysis: Analysis } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState("")
  const byKey = useMemo(() => new Map(variables.map(v => [v.key, v])), [variables])
  const kindOf = (key: string) => variableKind(key, variables)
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
      setError(message(cause, msg("The analysis couldn't be run.")))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="stats-grid">
      <section className="dashboard-card stats-wide" aria-labelledby="analyse-heading">
        <h2 id="analyse-heading" className="stats-card-title">{t("Analyse")}</h2>
        <div className="stats-kind" role="radiogroup" aria-label={t("Kind of analysis")}>
          {([["univariate", msg("One variable"), msg("Centre, spread, shape and outliers")], ["bivariate", msg("Two variables"), msg("Relationships, group differences and links")], ["multivariate", msg("Several variables"), msg("What explains a score, patterns, similar people")]] as const).map(([value, title, hint]) => (
            <label key={value} className="stats-kind-option">
              <input type="radio" name="stats-kind" checked={kind === value} onChange={() => { setKind(value); setResult(null) }} />
              <span><span className="stats-kind-title">{t(title)}</span><small>{t(hint)}</small></span>
            </label>
          ))}
        </div>
        {kind === "multivariate" ? <SeveralForm choice={several} variables={variables} onChange={next => { setSeveral(next); setResult(null) }} /> : <>
        <div className="stats-set-fields">
          <VariableSelect id="stats-x" label={kind === "bivariate" ? t("First variable") : t("Variable")} transform variables={variables} value={x} onChange={key => { setX(key); setResult(null) }} />
          {kind === "bivariate" && <VariableSelect id="stats-y" label={t("Second variable")} transform variables={variables.filter(v => v.key !== x)} value={y} onChange={key => { setY(key); setResult(null) }} />}
        </div>
        {[x, ...(kind === "bivariate" ? [y] : [])].flatMap(key => byKey.get(key) ?? []).map(v => <p key={v.key} className="field-hint">{[v.note ? t("{label}: {note}.", { label: g(v.label), note: g(v.note) }) : `${g(v.label)}:`, t("Comes from {source}.", { source: g(v.source ?? "") })].join(" ")}</p>)}
        </>}
        <div><Button className="dashboard-button" disabled={running || (kind === "bivariate" && (!y || y === x)) || (kind === "multivariate" && plainVariables(several, variables).length === 0)} onClick={() => void run()}><Play />{running ? t("Working it out…") : t("Run analysis")}</Button></div>
        {error && <p className="form-error-summary" role="alert">{t(error)}</p>}
      </section>
      {result && <ResultCard {...report} spec={result.spec} analysis={result.analysis} plots={plots}
        onPlot={next => { setPlot(next); setResult({ ...result, spec: { ...result.spec, plot: next } }) }} />}
    </div>
  )
}

/* ---------- Compare periods: the same people before and now ---------- */

function ComparePeriods({ orgId, set, level, variables, sets, personId, ...report }: ReportButtons & {
  orgId: string; set: EvaluationSet; level: Level; variables: Variable[]; sets: SetChoice[]; personId: string
}) {
  const t = useT()
  const { language } = useLanguage()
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

  if (!other || !form) return <p className="stats-muted">{t("There's only one period with evaluations so far. Once there's a second, the two can be compared here.")}</p>

  const run = async () => {
    setRunning(true)
    setError("")
    try {
      const spec: Spec = { kind: "periods", x: measure, y: null, other_period_id: other.period.id, other_form_ref: form.form_ref, plot }
      setResult({ spec, analysis: await statisticsApi.analyze(orgId, set, level, spec) })
    } catch (cause) {
      setResult(null)
      setError(message(cause, msg("The periods couldn't be compared.")))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="stats-grid">
      <section className="dashboard-card stats-wide" aria-labelledby="periods-heading">
        <h2 id="periods-heading" className="stats-card-title">{t("Compare periods")}</h2>
        <p className="stats-muted">{t("See what changed for the same people between the period chosen above and another one.")}</p>
        <div className="stats-set-fields">
          <div className="form-field">
            <label htmlFor="stats-other-period">{t("Compare with")}</label>
            <select id="stats-other-period" className="form-control" value={other.period.id} onChange={event => { setPeriodId(event.target.value); setFormRef(""); setResult(null) }}>
              {others.map(s => <option key={s.period.id} value={s.period.id}>{s.period.name}</option>)}
            </select>
          </div>
          {other.forms.length > 1 && (
            <div className="form-field">
              <label htmlFor="stats-other-form">{t("Its form")}</label>
              <select id="stats-other-form" className="form-control" value={form.form_ref} onChange={event => { setFormRef(event.target.value); setResult(null) }}>
                {other.forms.map(f => <option key={f.form_ref} value={f.form_ref}>{localName(f.name, language)}</option>)}
              </select>
            </div>
          )}
          <VariableSelect id="stats-measure" label={t("Value to compare")} variables={variables.filter(v => v.kind === "number")} value={measure} onChange={key => { setMeasure(key); setResult(null) }} />
        </div>
        {measure.startsWith("wos_") && <p className="field-hint">{t("Get the Web of Science numbers for both periods first: choose each one above. Older documents have had more time to be cited, so citations usually fall in the later period.")}</p>}
        <div><Button className="dashboard-button" disabled={running} onClick={() => void run()}><Play />{running ? t("Working it out…") : t("Compare")}</Button></div>
        {error && <p className="form-error-summary" role="alert">{t(error)}</p>}
      </section>
      {result && <ResultCard {...report} spec={result.spec} analysis={result.analysis} plots={PERIOD_PLOTS} personId={personId}
        onPlot={next => { setPlot(next); setResult({ ...result, spec: { ...result.spec, plot: next } }) }} />}
    </div>
  )
}

/* ---------- Data: what the statistics are made of ---------- */

function DataView({ data, error, levelName }: { data: DatasetOut | null; error: string; levelName: string }) {
  const t = useT()
  const { language } = useLanguage()
  const g = useWords()
  const [downloading, setDownloading] = useState(false)

  if (error) return <p className="form-error-summary" role="alert">{t(error)}</p>
  if (!data) return <p role="status">{t("Loading the data…")}</p>
  const o = data.overview
  const shown = data.variables.filter(v => v.kind === "number").slice(0, 8)

  const download = async () => {
    setDownloading(true)
    try {
      const { default: writeExcelFile } = await import("write-excel-file/browser")
      const header = [t("Full name"), t("Email"), ...data.variables.map(v => g(v.label))].map(value => ({ value, fontWeight: "bold" as const }))
      const rows = data.rows.map(r => [r.name, r.email, ...data.variables.map(v => { const value = r[v.key] ?? null; return typeof value === "string" ? g(value) : value })])
      const people = g(levelName || "Everyone")
      const name = [t("PEA statistics"), data.period.name, people].join(" - ").replace(/[\\/:*?"<>|]+/g, "_")
      await writeExcelFile([
        { sheet: t("Data"), data: [header, ...rows], stickyRowsCount: 1, columns: header.map((_, i) => ({ width: i < 2 ? 28 : 16 })) },
        { sheet: t("About"), data: [[t("Period: {period}; form: {form}", { period: data.period.name, form: data.form_name ? localName(data.form_name, language) : "" })], [t("People: {scope} ({n})", { scope: people, n: data.rows.length })], [t("Downloaded from PEA on {date}.", { date: new Date().toLocaleString("en-GB") })], ...data.variables.filter(v => v.note).map(v => [t("{label}: {note}", { label: g(v.label), note: g(v.note) })]), [t("Contains personal data from PEA. Keep it safe and delete it when it's no longer needed.")]], columns: [{ width: 120 }] },
      ]).toFile(`${name}.xlsx`)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="stats-grid">
      <div className="stats-kpis stats-wide">
        <Kpi label={t("People (rows)")} value={String(o.rows)} />
        <Kpi label={t("Variables")} value={String(o.variables)} note={t("{numbers} numbers, {categories} categories", { numbers: o.numbers, categories: o.categories })} />
        <Kpi label={t("Groups under 5 people")} value={String(o.groups.filter(group => group.small).length)} note={t("Treat their figures with care")} />
      </div>
      <section className="dashboard-card" aria-labelledby="missing-heading">
        <h2 id="missing-heading" className="stats-card-title">{t("Missing values")}</h2>
        <TableWrap label={t("Missing values")}>
          <table className="data-table stats-table">
            <thead><tr><th scope="col">{t("Variable")}</th><th scope="col">{t("Missing")}</th><th scope="col">%</th></tr></thead>
            <tbody>{o.missing.filter(m => m.missing > 0).map(m => <tr key={m.key}><th scope="row">{g(m.label)}</th><td>{m.missing}</td><td>{fmt(m.percent, 0)}%</td></tr>)}</tbody>
          </table>
        </TableWrap>
        {o.missing_by_department.filter(m => m.uneven).map(m => (
          <p key={m.key} className="stats-warnings">{t("{label} is missing more in some departments ({list}): comparing departments on it may be unfair.", { label: g(m.label), list: m.cells.filter(c => c.missing).map(c => t("{department} {missing} of {people}", { department: g(c.department), missing: c.missing, people: c.people })).join(", ") })}</p>
        ))}
        <p className="stats-muted">{t("A form not submitted yet has no scores, and a final score exists only once a form is approved. Web of Science numbers exist only for people who were checked, which needs a ResearcherID or ORCID. All of these are missing, not zero.")}</p>
      </section>
      <section className="dashboard-card" aria-labelledby="groups-size-heading">
        <h2 id="groups-size-heading" className="stats-card-title">{t("Group sizes")}</h2>
        <TableWrap label={t("Group sizes")}>
          <table className="data-table stats-table">
            <thead><tr><th scope="col">{t("Department")}</th><th scope="col">{t("People")}</th><th scope="col">{t("Not submitted")}</th></tr></thead>
            <tbody>{o.groups.map(group => <tr key={group.department}><th scope="row">{group.small ? t("{department} (small)", { department: g(group.department) }) : g(group.department)}</th><td>{group.people}</td><td>{group.not_submitted}</td></tr>)}</tbody>
          </table>
        </TableWrap>
      </section>
      {o.missing_by_department.length > 0 && (
        <section className="dashboard-card stats-wide" aria-labelledby="missing-map-heading">
          <h2 id="missing-map-heading" className="stats-card-title">{t("Where values are missing")}</h2>
          <TableWrap label={t("Missing values by department")}>
            <table className="data-table stats-table">
              <thead><tr><th scope="col">{t("Variable")}</th>{o.missing_by_department[0].cells.map(c => <th key={c.department} scope="col">{g(c.department)}</th>)}</tr></thead>
              <tbody>{o.missing_by_department.map(m => <tr key={m.key}><th scope="row">{g(m.label)}</th>{m.cells.map(c => <td key={c.department} style={{ background: c.missing ? `color-mix(in srgb, var(--warning) ${Math.round(8 + (37 * c.missing) / c.people)}%, var(--card))` : undefined }}>{t("{missing} of {people}", { missing: c.missing, people: c.people })}</td>)}</tr>)}</tbody>
            </table>
          </TableWrap>
        </section>
      )}
      <section className="dashboard-card stats-wide" aria-labelledby="duplicates-heading">
        <h2 id="duplicates-heading" className="stats-card-title">{t("Possible duplicates")}</h2>
        {o.duplicates.dois.length + o.duplicates.names.length === 0 && <p className="stats-muted">{t("None found: no article is entered twice in one form, and no two accounts have the same name.")}</p>}
        {o.duplicates.dois.length > 0 && <><p>{t("The same article more than once in one form:")}</p><ul className="stats-list">{o.duplicates.dois.map(d => <li key={d.name + d.doi}>{t("{name}: {doi} ({times} times)", { name: d.name, doi: d.doi, times: d.times })}</li>)}</ul></>}
        {o.duplicates.names.length > 0 && <><p>{t("Accounts with the same name (they may be different people):")}</p><ul className="stats-list">{o.duplicates.names.map(d => <li key={d.email}>{d.name} ({d.email})</li>)}</ul></>}
        <p className="stats-muted">{t("Nothing is removed. Co-authors entering the same article is fine, so it isn't listed.")}</p>
      </section>
      <section className="dashboard-card stats-wide" aria-labelledby="rows-heading">
        <div className="card-heading">
          <h2 id="rows-heading" className="stats-card-title">{t("The rows")}</h2>
          <Button variant="outline" className="dashboard-button" disabled={downloading} onClick={() => void download()}><Download />{downloading ? t("Preparing…") : t("Download data (Excel)")}</Button>
        </div>
        <TableWrap label={t("The rows")}>
          <table className="data-table stats-table">
            <thead><tr><th scope="col">{t("Full name")}</th><th scope="col">{t("Department")}</th><th scope="col">{t("Status")}</th>{shown.map(v => <th key={v.key} scope="col">{g(v.label)}</th>)}</tr></thead>
            <tbody>{data.rows.slice(0, 200).map(r => <tr key={r.person_id}><th scope="row">{r.name}</th><td>{g(String(r.department ?? ""))}</td><td>{g(String(r.status ?? ""))}</td>{shown.map(v => <td key={v.key}>{fmt(r[v.key] as number | null)}</td>)}</tr>)}</tbody>
          </table>
        </TableWrap>
        {data.rows.length > 200 && <p className="stats-muted">{t("The first 200 of {n} rows; the download has them all.", { n: data.rows.length })}</p>}
        <p className="stats-muted">{t("Opening this view and downloading are kept in the audit log, since the rows name people.")}</p>
      </section>
    </div>
  )
}
