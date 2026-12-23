import { msg, useT, type T } from "@/lib/i18n"
import { shortDateTime } from '@/lib/i18n/dates'
import { useLanguage } from '@/lib/language-context'
import { localName } from '@/lib/people'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Eye, EyeOff, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout'
import { ApiError } from '@/lib/api'
import { myEvaluationsApi, type EntryInput, type MyEvaluation, type MyEvaluationBrief } from '@/lib/evaluations'
import { useSession } from '@/lib/auth'
import { citationOf, findDoi, type WosArticle } from '@/lib/wos'
import { ContactCoordinator, type ContactTopic } from './ContactCoordinator'
import { EntryModal, type UsedDoi } from './EntryModal'
import { EvaluationIcon as Icon, EvaluationModal } from './EvaluationModal'
import { WosBadge } from './WosCheck'
import { MissingFromForm } from './MissingFromForm'
import { FromProfile } from './FromProfile'
import { outputInForm } from './output-in-form'
import { outputCitation, useOutputs, type ResearchOutput } from '@/lib/research-outputs'
import {
  byItem, changesSince, dayLabel, daysUntil, formScore, headingScore, isSent, recordScore, toForm,
  type EvaluationEntry, type EvaluationLinkState, type Heading, type RecordDef,
} from './evaluation-model'
import '@/components/forms/forms.css'
import './EvaluationForm.css'

const STATUSES = { Draft: msg('Draft'), Submitted: msg('Submitted'), Approved: msg('Approved'), Rejected: msg('Rejected'), Returned: msg('Returned'), 'In review': msg('In review'), Hidden: msg('Hidden') }
const statusLabels = { draft: 'Draft', submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected' } as const

function Badge({ status }: { status: keyof typeof STATUSES }) {
  const t = useT()
  return <span className={`evaluation-badge evaluation-badge-${status.toLowerCase().replace(' ', '-')}`}><Icon name={status === 'Approved' ? 'imgDot1' : status === 'Rejected' || status === 'Returned' ? 'imgDot2' : status === 'Submitted' || status === 'In review' ? 'imgDot3' : 'imgDot'} />{t(STATUSES[status])}</span>
}

const points = (t: T, value: number) => t("{n} pts", { n: Number.isInteger(value) ? value : value.toFixed(1) })
const recordLabel = (record: RecordDef) => (record.code ? `${record.code} ${record.name}` : record.name)
const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)

/** An item with sub-items: its name, details and the points its sub-items add together */
function HeadingCard({ heading, score }: { heading: Heading; score: number }) {
  const t = useT()
  const pts = (value: number) => points(t, value)
  return <div className="evaluation-heading" id={`heading-${heading.id}`}>
    <div className="evaluation-heading-title">
      <h3>{heading.code && <span className="evaluation-record-code">{heading.code}</span>}{heading.name}</h3>
      {heading.georgian && <small lang="ka">{heading.georgian}</small>}
      {heading.description && <p>{heading.description}</p>}
    </div>
    <div className="evaluation-subtotal"><p>{heading.maxPoints !== undefined ? t("Its sub-items together: max {max}", { max: pts(heading.maxPoints) }) : t("Its sub-items together")}</p><strong>{t("Subtotal: {points}", { points: pts(score) })}</strong></div>
  </div>
}

function RecordCard({ record, entries, locked, onAdd, onEdit, onToggleHidden, onAsk }: {
  record: RecordDef; entries: EvaluationEntry[]
  /** Submitted and not being updated, or outside the period */
  locked: boolean
  onAdd: () => void; onEdit: (entry: EvaluationEntry) => void; onToggleHidden: (entry: EvaluationEntry) => void; onAsk: (entry: EvaluationEntry) => void
}) {
  const t = useT()
  const pts = (value: number) => points(t, value)
  const sent = entries.filter(isSent)
  const full = record.maxEntries !== undefined && sent.length >= record.maxEntries
  const rate = record.variablePoints ? t("Points per entry") : t("{points} per entry", { points: pts(record.points) })
  const limit = record.maxPoints !== undefined ? t("max {max}", { max: pts(record.maxPoints) }) : record.maxEntries !== undefined ? t("up to {n} entries", { n: record.maxEntries }) : ''
  return <section className={`evaluation-record${!entries.length ? ' evaluation-record-empty' : ''}${record.parent ? ' evaluation-record-sub' : ''}`} aria-labelledby={`record-${record.id}`}>
    <div className="evaluation-record-header">
      <span className="evaluation-record-icon"><Icon name={record.icon} /></span>
      <div className="evaluation-record-title"><h2 id={`record-${record.id}`}>{record.code && <span className="evaluation-record-code">{record.code}</span>}{record.name}</h2>{record.georgian && <small lang="ka">{record.georgian}</small>}</div>
      <div className="evaluation-subtotal"><p>{[rate, limit].filter(Boolean).join(' · ')}</p><strong>{t("Subtotal: {points}", { points: pts(recordScore(record, entries)) })}</strong></div>
      {!locked && <Button variant="outline" className="evaluation-add" disabled={full} title={full ? t("This item counts at most {n} entries", { n: record.maxEntries ?? 0 }) : undefined} onClick={onAdd}><Icon name="imgIconPlus" />{t("Add entry")}</Button>}
    </div>
    {record.description && <p className="evaluation-record-description">{record.description}</p>}
    {/* As on the paper form: item 2.1's text box is "2.1.1 Performance indicator", with what to write in it */}
    {record.code && record.hint && <p className="evaluation-record-indicator"><span className="evaluation-record-code">{record.code}.1</span><span><strong>{t("Performance indicator")}</strong> {t(record.hint)}</span></p>}
    {entries.map((entry, index) => {
      const hidden = !isSent(entry)
      return <div className={`evaluation-entry${hidden ? ' evaluation-entry-hidden' : ''}`} key={entry.id}>
        <div className="evaluation-entry-row">
          <span className="evaluation-entry-number">{index + 1}</span>
          <div className="evaluation-entry-description"><p>{entry.description}</p><small>{hidden ? t("Hidden: not sent with your form") : [entry.detail, record.variablePoints && entry.points !== null ? pts(entry.points) : ''].filter(Boolean).join(' · ')}</small>{!hidden && entry.wos && <WosBadge check={entry.wos} />}</div>
          <div className="evaluation-attachment">{entry.files.length ? <><Icon name="imgIconClip" /><a href={entry.files[0].url} target="_blank" rel="noreferrer" title={entry.files.map(file => file.name).join(', ')}>{entry.files[0].name}{entry.files.length > 1 && ` +${entry.files.length - 1}`}</a></> : <span className="evaluation-no-file">{t("No file attached")}</span>}</div>
          <div className="evaluation-status"><Badge status={hidden ? 'Hidden' : statusLabels[entry.status]} /></div>
          <div className="evaluation-entry-actions">{locked ? <Icon name="imgIconLock" /> : <>
            {!hidden && <Button variant="outline" size="icon" className="icon-button" aria-label={t("Edit {description}", { description: entry.description })} onClick={() => onEdit(entry)}><Icon name="imgIconEdit" /></Button>}
            <Button variant="outline" size="icon" className="icon-button" aria-label={hidden ? t("Show {description} again", { description: entry.description }) : t("Hide {description}", { description: entry.description })} title={hidden ? t("Show again: send it with your form") : t("Hide: don't send it with your form")} onClick={() => onToggleHidden(entry)}>{hidden ? <Eye /> : <EyeOff />}</Button>
          </>}</div>
        </div>
        {!hidden && entry.status === 'rejected' && entry.review_comment && <div className="evaluation-rejection"><Icon name="imgIconAlert1" /><p>{entry.review_comment}</p><button type="button" className="evaluation-ask" onClick={() => onAsk(entry)}><Mail aria-hidden="true" />{t("Ask coordinator")}</button></div>}
      </div>
    })}
  </section>
}

/** Picks the evaluation to show: the open period's, or else the newest */
const pick = (list: MyEvaluationBrief[]) => (list.find(item => item.period.status === 'open') ?? list[0])?.id ?? ''

export function EvaluationForm() {
  const t = useT()
  const { language } = useLanguage()
  const pts = (value: number) => points(t, value)
  const formatWhen = (iso: string) => shortDateTime(new Date(iso), language)
  const session = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const [list, setList] = useState<MyEvaluationBrief[] | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [evaluation, setEvaluation] = useState<MyEvaluation | null>(null)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState('')
  const [editing, setEditing] = useState<{ record: RecordDef; entry?: EvaluationEntry; initial?: { description: string; detail: string }; choices?: RecordDef[] } | null>(null)
  const [contact, setContact] = useState<{ topic?: ContactTopic } | null>(null)
  const [preview, setPreview] = useState(false)
  const [review, setReview] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  /** The link (router location) whose entry was last opened, so each new link opens its entry once */
  const linkHandled = useRef('')
  // Research outputs on My profile: offered as entries ("From your profile", and in the entry dialog)
  const { outputs } = useOutputs()

  useEffect(() => {
    let cancelled = false
    myEvaluationsApi.list()
      .then(found => { if (!cancelled) { setList(found); setSelectedId(current => current || pick(found)) } })
      .catch(cause => { if (!cancelled) setLoadError(message(cause, msg("Your evaluation couldn't be loaded."))) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    myEvaluationsApi.get(selectedId)
      .then(found => { if (!cancelled) { setEvaluation(found); setLoadError('') } })
      .catch(cause => { if (!cancelled) setLoadError(message(cause, msg("Your evaluation couldn't be loaded."))) })
    return () => { cancelled = true }
  }, [selectedId])

  const form = useMemo(() => (evaluation ? toForm(evaluation.structure, language) : null), [evaluation, language])

  // Other pages can link straight to one entry (e.g. the dashboard's "Fix"): open its part and its edit dialog
  useEffect(() => {
    if (!evaluation || !form || linkHandled.current === location.key) return
    linkHandled.current = location.key
    const target = (location.state as EvaluationLinkState | null)?.edit
    if (!target) return
    navigate(location.pathname, { replace: true, state: null }) // a reload doesn't reopen the dialog
    const entry = evaluation.entries.find(item => item.id === target.entryId)
    const record = form.items.get(target.recordId)
    const part = form.parts.find(item => item.items.some(other => other.id === target.recordId))
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the entry a notification link points to, once the evaluation has loaded
    if (part) setTab(part.id)
    if (entry && record && evaluation.can_edit) setEditing({ record, entry })
  }, [evaluation, form, location.key, location.pathname, location.state, navigate])

  const breadcrumb = [{ label: t("Evaluation form") }]
  if (!evaluation || !form) {
    return <WorkspaceLayout breadcrumb={breadcrumb}>{() => <div className="dashboard-content evaluation-page">
      <div className="page-heading"><div><h1>{t("Evaluation form")}</h1></div></div>
      {loadError ? <p className="form-error-summary" role="alert">{t(loadError)}</p>
        : list && list.length === 0 ? <section className="dashboard-card evaluation-empty-state">
          <h2>{t("No evaluation form yet")}</h2>
          <p>{t("Your coordinator sends you the form when an evaluation period starts, and it appears here.")}</p>
          <Button variant="outline" className="dashboard-button" onClick={() => setContact({})}><Mail aria-hidden="true" />{t("Contact coordinator")}</Button>
        </section>
          : <p role="status">{t("Loading your evaluation…")}</p>}
      {contact && <ContactCoordinator topic={contact.topic} onClose={() => setContact(null)} />}
    </div>}</WorkspaceLayout>
  }

  const { period } = evaluation
  const locked = !evaluation.can_edit
  const closed = period.status === 'closed'
  const upcoming = period.status === 'upcoming'
  const updating = evaluation.state === 'updating'
  const approved = evaluation.review_state === 'approved'
  const returned = evaluation.review_state === 'returned' && !updating
  const submittedAt = evaluation.submitted_at
  const deadline = dayLabel(period.ends_on, language)
  const daysLeft = daysUntil(period.ends_on)
  const setBy = evaluation.deadline_extended ? t("extended for you") : t("set by your admin")
  const entries = evaluation.entries
  const grouped = byItem(entries)
  const listOf = (id: string) => grouped[id] ?? []
  const sent = entries.filter(isSent)
  const hiddenCount = entries.length - sent.length
  const missingFiles = sent.filter(entry => !entry.files.length).length
  const rejected = sent.filter(entry => entry.status === 'rejected').length
  const score = formScore(form, grouped)
  const shortfalls = score.scores.filter(({ part, counted }) => part.min !== undefined && counted < part.min)
  const changes = updating && evaluation.submission ? changesSince(evaluation.submission, entries) : null
  const nothingToResubmit = updating && !changes?.any
  const changeSummary = changes && [
    changes.changed && t(changes.changed === 1 ? "{n} new or changed entry" : "{n} new or changed entries", { n: changes.changed }),
    changes.hidden && t("{n} hidden", { n: changes.hidden }),
    changes.shown && t("{n} shown again", { n: changes.shown }),
  ].filter(Boolean).join(' · ')
  const activePart = form.parts.find(part => part.id === tab) ?? form.parts[0]
  const activeScore = score.scores.find(item => item.part.id === activePart.id)!
  const allItems = [...form.items.values()]

  const replaceEntry = (entry: EvaluationEntry) => setEvaluation(current => current && ({
    ...current, entries: current.entries.some(item => item.id === entry.id) ? current.entries.map(item => (item.id === entry.id ? entry : item)) : [...current.entries, entry],
  }))

  async function saveEntry(input: EntryInput) {
    if (!editing || !evaluation) return null
    try {
      const saved = editing.entry
        ? await myEvaluationsApi.updateEntry(evaluation.id, editing.entry.id, input)
        : await myEvaluationsApi.addEntry(evaluation.id, input)
      replaceEntry(saved)
      setEditing(null)
      setNotice(editing.entry ? t("Entry saved.") : t("Entry added."))
      setActionError('')
      return null
    } catch (cause) {
      return message(cause, t("The entry couldn't be saved. Try again."))
    }
  }

  async function toggleHidden(entry: EvaluationEntry) {
    if (!evaluation) return
    try {
      replaceEntry(await myEvaluationsApi.setHidden(evaluation.id, entry.id, isSent(entry)))
      setNotice(isSent(entry) ? t("“{description}” is hidden and won't be sent with your form. You can show it again at any time.", { description: entry.description }) : t("“{description}” will be sent with your form again.", { description: entry.description }))
      setActionError('')
    } catch (cause) {
      setActionError(message(cause, t("That didn't work. Try again.")))
    }
  }

  async function run(action: (id: string) => Promise<MyEvaluation>, done: (result: MyEvaluation) => string) {
    if (!evaluation || busy) return
    setBusy(true)
    try {
      const result = await action(evaluation.id)
      setEvaluation(result)
      setNotice(done(result))
      setActionError('')
      setReview(false)
    } catch (cause) {
      setActionError(message(cause, t("That didn't work. Try again.")))
      setReview(false)
    } finally {
      setBusy(false)
    }
  }

  const submit = () => run(myEvaluationsApi.submit, () => updating ? t("Resubmitted. Your coordinator can see it now. You can update it until {deadline}.", { deadline }) : t("Submitted. Your coordinator can see it now. You can update it until {deadline}.", { deadline }))
  const startUpdate = () => run(myEvaluationsApi.reopen, () => t("Your form is open again. Add or change entries, then resubmit before {deadline}.", { deadline }))
  const discardUpdate = () => run(myEvaluationsApi.discard, result => t("Changes discarded. Your form is as you submitted it on {date}.", { date: formatWhen(result.submitted_at!) }))

  const ask = (record: RecordDef, entry: EvaluationEntry) => setContact({ topic: { record: recordLabel(record), entry: entry.description, comment: entry.review_comment ?? undefined } })
  /** DOIs in every entry except the one being edited */
  const usedDois = (except?: string) => {
    const used = new Map<string, UsedDoi>()
    for (const entry of entries) {
      const doi = entry.wos?.doi ?? findDoi(entry.detail) ?? findDoi(entry.description)
      if (doi && entry.id !== except && !used.has(doi)) used.set(doi, { recordId: entry.item_id, description: entry.description })
    }
    return used
  }
  /** The form item an output most likely belongs to: by its kind, then by words in the items' names */
  const likelyItem = (output: ResearchOutput) => {
    const patterns = output.kind === 'dataset' ? [/data/i, /software|program/i] : output.kind === 'software' ? [/software|program|code/i]
      : output.subtype === 'Book' ? [/monograph|book/i] : output.subtype === 'Book chapter' ? [/chapter/i]
        : output.subtype === 'Conference paper' ? [/conference|proceeding/i, /article/i] : [/article/i]
    for (const pattern of patterns) {
      const found = allItems.find(item => pattern.test(item.english))
      if (found) return found
    }
    return allItems[0]
  }
  /** "From your profile": a new entry for the output, filled in */
  const addOutput = (output: ResearchOutput) =>
    setEditing({ record: likelyItem(output), initial: { description: outputCitation(output), detail: output.doi || output.url }, choices: allItems })
  /** Outputs not in the form yet, for the entry dialog's "Fill in from my profile" */
  const outputsNotInForm = outputs.filter(output => !outputInForm(output, entries))
  /** "Missing from your form": a new entry for the article, in the item most likely meant for articles */
  const addArticle = (article: WosArticle) => {
    const likely = allItems.find(item => /article/i.test(item.english)) ?? allItems[0]
    setEditing({ record: likely, initial: { description: citationOf(article), detail: article.doi }, choices: allItems })
  }

  return <WorkspaceLayout breadcrumb={breadcrumb}>{() => <div className="dashboard-content evaluation-page">
    <div className="page-heading"><div><h1>{t("Evaluation form")}</h1><p>{period.name} · {localName(evaluation.form_name, language)}</p></div>
      <div className="evaluation-actions">
        {list && list.length > 1 && <select className="form-control evaluation-period-select" aria-label={t("Evaluation period")} value={evaluation.id} onChange={event => { setEvaluation(null); setTab(''); setNotice(''); setSelectedId(event.target.value) }}>
          {list.map(item => <option key={item.id} value={item.id}>{item.period.name}</option>)}
        </select>}
        <Badge status={approved ? 'Approved' : returned ? 'Returned' : submittedAt && !updating ? 'Submitted' : 'Draft'} />
        <Button variant="outline" className="dashboard-button" onClick={() => setContact({})}><Mail aria-hidden="true" />{t("Contact coordinator")}</Button>
        <Button variant="outline" className="dashboard-button" onClick={() => setPreview(true)}><Icon name="imgIconEye" />{t("Preview")}</Button>
      </div>
    </div>
    {notice && <p className="evaluation-notice" role="status">{notice}</p>}
    {actionError && <p className="form-error-summary" role="alert">{t(actionError)}</p>}
    {approved
      ? <div className="evaluation-banner evaluation-banner-info evaluation-banner-approved"><Icon name="imgIconCheck" /><div><p>{t("Your evaluation was approved: final score {points}", { points: pts(evaluation.final_score ?? 0) })}</p><small>{evaluation.review_comment ? t("Approved on {date}. “{comment}” Only approved entries count; the form can't be changed any more.", { date: formatWhen(evaluation.reviewed_at!), comment: evaluation.review_comment }) : t("Approved on {date}. Only approved entries count; the form can't be changed any more.", { date: formatWhen(evaluation.reviewed_at!) })}</small></div></div>
      : upcoming
      ? <div className="evaluation-banner evaluation-banner-info"><Icon name="imgIconClock" /><div><p>{t("This evaluation opens on {date}", { date: dayLabel(period.starts_on, language) })}</p><small>{t("You can fill in and submit your form from then until {deadline}.", { deadline })}</small></div></div>
      : closed
        ? <div className="evaluation-banner evaluation-banner-info"><Icon name="imgIconLock" /><div><p>{t("The evaluation period has ended")}</p><small>{submittedAt ? t("You submitted your form on {date}. Contact your coordinator if something needs to change.", { date: formatWhen(submittedAt) }) : t("Your form wasn't submitted before the deadline. Contact your coordinator if something needs to change.")}</small></div></div>
        : returned
          ? <div className="evaluation-banner"><Icon name="imgIconAlert" /><div><p>{t("Your coordinator returned your form")}</p><small>{t("“{comment}” Use “Update submission” to fix it, then resubmit before {deadline}.", { comment: evaluation.review_comment ?? '', deadline })}</small></div><Button variant="outline" className="dashboard-button evaluation-banner-action" disabled={busy} onClick={() => void startUpdate()}><Icon name="imgIconUnlock" />{t("Update submission")}</Button></div>
        : submittedAt && !updating
          ? <div className="evaluation-banner evaluation-banner-info"><Icon name="imgIconLock" /><div><p>{t("Submitted on {date}", { date: formatWhen(submittedAt) })}</p><small>{t("Got a new article or something to fix? You can update and resubmit your form until {deadline}. Approved entries stay approved unless you change them.", { deadline })}</small></div><Button variant="outline" className="dashboard-button evaluation-banner-action" disabled={busy} onClick={() => void startUpdate()}><Icon name="imgIconUnlock" />{t("Update submission")}</Button></div>
          : updating && submittedAt
            ? <div className="evaluation-banner evaluation-banner-info"><Icon name="imgIconUnlock" /><div><p>{t("Updating your submitted form")}</p><small>{t("Your coordinator keeps seeing the version you sent on {date} until you resubmit.", { date: formatWhen(submittedAt) })}{changeSummary && ' '}{changeSummary && t("Changes so far: {changes}.", { changes: changeSummary })}</small></div><Button variant="outline" className="dashboard-button evaluation-banner-action" disabled={busy} onClick={() => void discardUpdate()}>{t("Discard changes")}</Button></div>
            : null}
    {!locked && rejected > 0 && <div className="evaluation-banner"><Icon name="imgIconAlert" /><div><p>{t(rejected === 1 ? "{n} entry was rejected" : "{n} entries were rejected", { n: rejected })}</p><small>{submittedAt
      ? t(rejected === 1 ? "Fix the entry and resubmit, or hide it if you'd rather not send it. Not sure what's wrong? Use “Ask coordinator” on the entry." : "Fix the entries and resubmit, or hide them if you'd rather not send them. Not sure what's wrong? Use “Ask coordinator” on the entry.")
      : t(rejected === 1 ? "Fix the entry and submit, or hide it if you'd rather not send it. Not sure what's wrong? Use “Ask coordinator” on the entry." : "Fix the entries and submit, or hide them if you'd rather not send them. Not sure what's wrong? Use “Ask coordinator” on the entry.")}</small></div></div>}
    {period.status === 'open' && !approved && <FromProfile entries={entries} years={{ from: period.publication_from, to: period.publication_to }} locked={locked} onAdd={addOutput} />}
    {period.status === 'open' && !approved && <MissingFromForm entries={entries} onProfile={new Set(outputs.map(output => output.doi).filter(Boolean))} years={{ from: period.publication_from, to: period.publication_to }} locked={locked} onAdd={addArticle} />}
    <div className="evaluation-tabs" role="tablist" aria-label={t("Evaluation sections")}>
      {form.parts.map(part => <button key={part.id} type="button" role="tab" id={`evaluation-tab-${part.id}`} aria-selected={activePart.id === part.id} aria-controls="evaluation-tabpanel" onClick={() => setTab(part.id)}>{[part.numeral, part.name].filter(Boolean).join(' · ')}<span className="evaluation-tab-score">{pts(score.scores.find(item => item.part.id === part.id)?.raw ?? 0)}</span></button>)}
    </div>
    <div className="evaluation-columns">
      <div className="evaluation-records" id="evaluation-tabpanel" role="tabpanel" aria-labelledby={`evaluation-tab-${activePart.id}`}>
        <div className="evaluation-part-header">
          <div><h2>{activePart.numeral && `${activePart.numeral}. `}{activePart.name} {activePart.georgian && <small lang="ka">{activePart.georgian}</small>}</h2><p>{activePart.rule && `${t(activePart.rule)}. `}{t("Add one entry per unit (one article, one semester, one grant…) with its evidence.")}</p></div>
          <div className="evaluation-part-score"><strong>{pts(activeScore.raw)}</strong><span>{activePart.min !== undefined ? t("of at least {min}", { min: activePart.min }) : activePart.cap !== undefined ? t("{points} counted (max {cap})", { points: pts(activeScore.counted), cap: activePart.cap }) : t("entered")}</span></div>
        </div>
        {activePart.items.map((record, index) => {
          const heading = record.parent && record.parent !== activePart.items[index - 1]?.parent ? activePart.headings.get(record.parent) : undefined
          return <Fragment key={record.id}>
            {heading && <HeadingCard heading={heading} score={headingScore(activePart, heading, grouped)} />}
            <RecordCard record={record} entries={listOf(record.id)} locked={locked}
              onAdd={() => setEditing({ record })} onEdit={entry => setEditing({ record, entry })}
              onToggleHidden={entry => void toggleHidden(entry)} onAsk={entry => ask(record, entry)} />
          </Fragment>
        })}
      </div>
      <aside className="evaluation-summary" aria-label={t("Evaluation summary")}>
        <section className="dashboard-card"><h2>{approved ? t("Final score") : t("Your score")}</h2>
          <div className="evaluation-score"><strong>{approved ? evaluation.final_score : Number.isInteger(score.total) ? score.total : score.total.toFixed(1)}</strong><span>{form.totalMinimum !== undefined ? t("pts of at least {n}", { n: form.totalMinimum }) : t("pts")}</span></div>
          {form.totalMinimum !== undefined && <progress value={Math.min(score.total, form.totalMinimum)} max={form.totalMinimum} aria-label={t("Total towards the {n}-point minimum", { n: form.totalMinimum })} />}
          <dl className="evaluation-parts">{score.scores.map(({ part, raw, counted }) => {
            const ok = part.min === undefined || counted >= part.min
            return <div key={part.id}><dt><button type="button" className="text-action" onClick={() => setTab(part.id)}>{[part.numeral, part.name].filter(Boolean).join('. ')}</button></dt><dd><span className={ok ? undefined : 'evaluation-short'}>{pts(part.cap !== undefined ? counted : raw)}</span><small>{part.min !== undefined ? t("min {min}", { min: part.min }) : part.cap !== undefined ? t("max {cap}", { cap: part.cap }) : ''}</small></dd></div>
          })}</dl>
          <small>{approved ? t("Points from your approved entries, within the form's limits.") : t("Only approved entries count towards your final score. This total includes entries waiting for review; rejected and hidden entries don't count.")}</small>
        </section>
        <section className="dashboard-card">{locked
          ? <><h2>{t("Review status")}</h2>
            {submittedAt ? <><div className="evaluation-check"><span>{t("Status")}</span><Badge status={approved ? 'Approved' : returned ? 'Returned' : 'In review'} /></div><small>{t("Submitted on {date}", { date: formatWhen(submittedAt) })}</small></> : <p className="evaluation-check"><Icon name="imgIconAlert2" />{t("Not submitted")}</p>}
            {period.status === 'open' && submittedAt && !approved && <><Button variant="outline" className="dashboard-button" disabled={busy} onClick={() => void startUpdate()}><Icon name="imgIconUnlock" />{t("Update submission")}</Button><small>{t("Add a new entry or fix one, then resubmit before {deadline}.", { deadline })}</small></>}
          </>
          : <><h2>{updating ? t("Before you resubmit") : t("Before you submit")}</h2>
            {sent.length === 0 && <p className="evaluation-check"><Icon name="imgIconAlert2" />{t("Add at least one entry")}</p>}
            {shortfalls.map(({ part, counted }) => <p className="evaluation-check" key={part.id}><Icon name="imgIconAlert2" />{t("{name}: {points} of the required {min}", { name: part.name, points: pts(counted), min: part.min ?? 0 })}</p>)}
            {form.totalMinimum !== undefined && score.total < form.totalMinimum && <p className="evaluation-check"><Icon name="imgIconAlert2" />{t("Total: {points} of the required {min}", { points: pts(score.total), min: form.totalMinimum })}</p>}
            {sent.length > 0 && shortfalls.length === 0 && (form.totalMinimum === undefined || score.total >= form.totalMinimum) && <p className="evaluation-check"><Icon name="imgIconCheck" />{t("Your entries meet the form's minimums")}</p>}
            {missingFiles > 0 && <p className="evaluation-check"><Icon name="imgIconAlert2" />{t(missingFiles === 1 ? "{n} entry has no attachment" : "{n} entries have no attachment", { n: missingFiles })}</p>}
            {rejected > 0 && <p className="evaluation-check"><Icon name="imgIconAlert2" />{t(rejected === 1 ? "{n} entry was rejected and needs a fix" : "{n} entries were rejected and need a fix", { n: rejected })}</p>}
            {hiddenCount > 0 && <p className="evaluation-check"><EyeOff aria-hidden="true" className="evaluation-check-icon" />{t(hiddenCount === 1 ? "{n} hidden entry won't be sent" : "{n} hidden entries won't be sent", { n: hiddenCount })}</p>}
            <hr />
            <Button className="dashboard-button" disabled={nothingToResubmit || sent.length === 0} onClick={() => { setConfirmed(false); setReview(true) }}><Icon name="imgIconSend" />{updating ? t("Review & resubmit") : t("Review & submit")}</Button>
            {nothingToResubmit && <small>{t("No changes since you submitted.")}</small>}
            <small>{t("Entries are saved as soon as you save them; there's nothing else to save.")}</small>
          </>}
        </section>
        <section className="dashboard-card"><h2>{t("Deadline")}</h2><div className="evaluation-deadline"><span><Icon name="imgIconClock" /></span><div><p>{deadline}</p><small>{closed ? t("The evaluation period has ended") : upcoming ? t("Opens on {date}", { date: dayLabel(period.starts_on, language) }) : daysLeft === 0 ? `${t("Last day today")} · ${setBy}` : `${t(daysLeft === 1 ? "{n} day left" : "{n} days left", { n: daysLeft })} · ${setBy}`}</small></div></div><small>{t("Until the deadline you can resubmit as often as you need, e.g. when a new article is published.")}</small></section>
      </aside>
    </div>
    {editing && <EntryModal record={editing.record} entry={editing.entry} initial={editing.initial} itemChoices={editing.choices} usedDois={usedDois(editing.entry?.id)}
      profileOutputs={editing.entry || editing.initial ? undefined : outputsNotInForm}
      recordName={id => form.items.get(id)?.name ?? t("another item")} onClose={() => setEditing(null)} onSave={saveEntry} />}
    {contact && <ContactCoordinator period={period.name} topic={contact.topic} onClose={() => setContact(null)} />}
    <EvaluationModal open={review} onClose={() => setReview(false)}
      title={updating ? t("Resubmit evaluation?") : t("Submit evaluation for review?")}
      description={updating && submittedAt ? t("This replaces the version you sent on {date}. New and changed entries go to review; approved entries you didn't change stay approved.", { date: formatWhen(submittedAt) }) : t("Your form goes to your coordinator for review. You can still update and resubmit it until {deadline}.", { deadline })}>
      <div className="evaluation-modal-body">
        <dl className="evaluation-review-stats">
          {updating && changeSummary && <div><dt>{t("Changes")}</dt><dd>{changeSummary}</dd></div>}
          <div><dt>{t("Items with entries")}</dt><dd>{t("{n} of {total}", { n: allItems.filter(record => listOf(record.id).some(isSent)).length, total: allItems.length })}</dd></div>
          <div><dt>{t("Entries sent")}</dt><dd>{sent.length}</dd></div>
          {hiddenCount > 0 && <div><dt>{t("Hidden (not sent)")}</dt><dd>{hiddenCount}</dd></div>}
          <div><dt>{t("Total")}</dt><dd>{form.totalMinimum !== undefined ? t("{n} of {total}", { n: pts(score.total), total: form.totalMinimum }) : pts(score.total)}</dd></div>
        </dl>
        {missingFiles > 0 && <div className="evaluation-warning"><Icon name="imgIconAlert2" /><div><p>{t(missingFiles === 1 ? "{n} entry has no attachment" : "{n} entries have no attachment", { n: missingFiles })}</p><small>{t("They can still be submitted, but your coordinator may reject them.")}</small></div></div>}
        <label className="evaluation-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />{t("I confirm that the information I provided is accurate.")}</label>
      </div>
      <div className="evaluation-modal-footer"><Button variant="outline" className="dashboard-button" onClick={() => setReview(false)}>{t("Go back")}</Button><Button className="dashboard-button" disabled={!confirmed || busy || nothingToResubmit || sent.length === 0} onClick={() => void submit()}><Icon name="imgIconSend" />{busy ? t("Sending…") : updating ? t("Resubmit") : t("Submit for review")}</Button></div>
    </EvaluationModal>
    <EvaluationModal open={preview} onClose={() => setPreview(false)} wide title={t("Evaluation preview")} description={`${period.name} · ${session?.name ?? ''}`}>
      <div className="evaluation-modal-body evaluation-preview">
        {hiddenCount > 0 && <p className="evaluation-entry-note"><EyeOff aria-hidden="true" className="evaluation-check-icon" />{t(hiddenCount === 1 ? "{n} hidden entry is left out: it isn't sent with your form." : "{n} hidden entries are left out: they aren't sent with your form.", { n: hiddenCount })}</p>}
        {score.scores.map(({ part, raw }) => <section key={part.id}><h2>{[part.numeral, part.name].filter(Boolean).join('. ')} · {pts(raw)}</h2>{part.items.some(record => listOf(record.id).some(isSent)) ? part.items.flatMap(record => listOf(record.id).filter(isSent).map(entry => <div key={entry.id}><p>{record.code ? `${record.code} · ` : ''}{entry.description}</p><small>{[entry.detail, entry.files.length ? entry.files.map(file => file.name).join(', ') : t("No file attached")].filter(Boolean).join(' · ')}</small><Badge status={statusLabels[entry.status]} /></div>)) : <small>{t("No entries yet.")}</small>}</section>)}
      </div><div className="evaluation-modal-footer"><Button variant="outline" className="dashboard-button" onClick={() => setPreview(false)}>{t("Close preview")}</Button></div>
    </EvaluationModal>
  </div>}</WorkspaceLayout>
}
