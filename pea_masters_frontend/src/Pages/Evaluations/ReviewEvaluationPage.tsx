import { msg, useT, type T } from "@/lib/i18n"
import { useEffect, useMemo, useState } from "react"
import { useNavigate, useParams, useSearchParams } from "react-router"
import { Check, CheckCircle2, Download, ExternalLink, LoaderCircle, RotateCcw, SearchCheck, Undo2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceLayout } from "@/components/layout/WorkspaceLayout"
import { ApiError } from "@/lib/api"
import { peopleOrganizations, useSession } from "@/lib/auth"
import { reviewApi, type EvaluationReview, type ReviewEntry } from "@/lib/evaluations"
import { downloadEvaluation } from "@/lib/evaluation-export"
import { shortDate } from "@/lib/i18n/dates"
import { useLanguage, type Language } from "@/lib/language-context"
import { localName } from "@/lib/people"
import type { WosArticle } from "@/lib/wos"
import { ConfirmDialog } from "@/Pages/CvBuilder/cv-ui"
import { EvaluationIcon as Icon } from "@/Pages/EvaluationForm/EvaluationModal"
import { WosBadge } from "@/Pages/EvaluationForm/WosCheck"
import { byItem, formScore, toForm, type RecordDef } from "@/Pages/EvaluationForm/evaluation-model"
import "@/components/forms/forms.css"
import "@/Pages/EvaluationForm/EvaluationForm.css"
import "./SendEvaluationsPage.css"

const points = (t: T, value: number) => t("{n} pts", { n: Number.isInteger(value) ? value : value.toFixed(1) })
/** "1 Sep 2026, 14:30" */
const whenIn = (language: Language) => (iso: string) => `${shortDate(new Date(iso), language)}, ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)
const statusLabel = { submitted: msg("Waiting"), approved: msg("Approved"), rejected: msg("Rejected") } as const

/** The server's own Web of Science look-up of the entry's DOI, on request */
function ServerCheck({ orgId, evaluationId, entry, researcher }: { orgId: string; evaluationId: string; entry: ReviewEntry; researcher: string }) {
  const t = useT()
  const [state, setState] = useState<{ status: "idle" } | { status: "checking" } | { status: "done"; article: WosArticle } | { status: "error"; message: string }>({ status: "idle" })
  const check = async () => {
    setState({ status: "checking" })
    try {
      setState({ status: "done", article: await reviewApi.checkDoi(orgId, evaluationId, entry.id) })
    } catch (cause) {
      setState({ status: "error", message: message(cause, msg("Web of Science couldn't be checked.")) })
    }
  }
  if (state.status === "idle") return <button type="button" className="text-action review-check" onClick={() => void check()}><SearchCheck aria-hidden="true" />{t("Check {doi} in Web of Science", { doi: entry.doi ?? "" })}</button>
  if (state.status === "checking") return <p className="review-check" role="status"><LoaderCircle className="wos-spin" aria-hidden="true" />{t("Checking {doi}…", { doi: entry.doi ?? "" })}</p>
  if (state.status === "error") return <p className="review-check review-check-bad" role="status">{t(state.message)}</p>
  const { article } = state
  if (!article.found) return <p className="review-check review-check-bad" role="status">{t("Checked now: {doi} isn't in Web of Science Core Collection.", { doi: article.doi })}</p>
  return <p className="review-check review-check-good" role="status">
    <CheckCircle2 aria-hidden="true" />
    <span>{[t("Checked now: in Web of Science"), [article.source_title, article.year].filter(Boolean).join(", "), article.times_cited !== null && t(article.times_cited === 1 ? "cited {n} time" : "cited {n} times", { n: article.times_cited })].filter(Boolean).join(" · ")}
      {article.includes_you === false && <strong> {t("{name} isn't among its authors", { name: researcher.split(/\s+/).pop() ?? "" })}</strong>}
      {article.record_url && <> · <a href={article.record_url} target="_blank" rel="noreferrer">{t("Open record")}<ExternalLink aria-hidden="true" /></a></>}</span>
  </p>
}

function EntryReview({ entry, record, orgId, review, busy, onDecide }: {
  entry: ReviewEntry; record: RecordDef; orgId: string; review: EvaluationReview; busy: boolean
  onDecide: (decision: "approved" | "rejected" | "submitted", comment?: string) => Promise<string | null>
}) {
  const t = useT()
  const pts = (value: number) => points(t, value)
  const [rejecting, setRejecting] = useState(false)
  const [comment, setComment] = useState("")
  const [error, setError] = useState("")
  const decided = entry.status !== "submitted"
  const reject = async () => {
    if (!comment.trim()) { setError(t("Say why it's rejected, so they know what to fix.")); return }
    const failure = await onDecide("rejected", comment.trim())
    if (failure) setError(failure)
    else { setRejecting(false); setComment(""); setError("") }
  }
  return (
    <div className="review-entry" data-status={entry.status}>
      <div className="review-entry-main">
        <p className="review-entry-title">{entry.description}</p>
        <small>{[entry.detail, record.variablePoints && entry.points !== null ? t("{points} claimed", { points: pts(entry.points) }) : pts(record.points)].filter(Boolean).join(" · ")}</small>
        <div className="review-entry-files">
          {entry.files.length
            ? entry.files.map(file => <a key={file.id} href={file.url} target="_blank" rel="noreferrer"><Icon name="imgIconClip" />{file.name}</a>)
            : <span className="evaluation-no-file">{t("No file attached")}</span>}
        </div>
        {entry.wos && <WosBadge check={entry.wos} />}
        {entry.doi && <ServerCheck orgId={orgId} evaluationId={review.id} entry={entry} researcher={review.person.display_name} />}
        {entry.status === "rejected" && entry.review_comment && <p className="review-entry-comment">“{entry.review_comment}”</p>}
      </div>
      <div className="review-entry-side">
        <span className={`status-badge ${entry.status === "approved" ? "status-active" : entry.status === "rejected" ? "status-rejected" : "status-submitted"}`}>{t(statusLabel[entry.status])}</span>
        {review.can_review && !rejecting && (
          <div className="review-entry-actions">
            {decided
              ? <Button variant="outline" size="sm" disabled={busy} onClick={() => void onDecide("submitted")} aria-label={t("Undo the decision on {description}", { description: entry.description })}><Undo2 />{t("Undo")}</Button>
              : <>
                <Button size="sm" className="review-approve" disabled={busy} onClick={() => void onDecide("approved")} aria-label={t("Approve {description}", { description: entry.description })}><Check />{t("Approve")}</Button>
                <Button variant="outline" size="sm" disabled={busy} onClick={() => setRejecting(true)} aria-label={t("Reject {description}", { description: entry.description })}><X />{t("Reject")}</Button>
              </>}
          </div>
        )}
      </div>
      {rejecting && (
        <div className="review-reject">
          <label htmlFor={`reject-${entry.id}`}>{t("Why is it rejected? The researcher sees this.")}</label>
          <textarea id={`reject-${entry.id}`} className="form-control" rows={2} maxLength={1000} value={comment} placeholder={t("e.g. The attached PDF is a different article.")}
            onChange={event => { setComment(event.target.value); setError("") }} />
          {error && <p className="field-error" role="alert">{t(error)}</p>}
          <div className="review-reject-actions">
            <Button variant="outline" size="sm" onClick={() => { setRejecting(false); setComment(""); setError("") }}>{t("Cancel")}</Button>
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => void reject()}>{t("Reject entry")}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Admins and Coordinators: one researcher's submitted form. Decide on each entry, then approve the form (final: the
 * score counts approved entries) or return it with a comment.
 */
export function ReviewEvaluationPage() {
  const t = useT()
  const pts = (value: number) => points(t, value)
  const { evaluationId = "" } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const session = useSession()
  const organizations = session ? peopleOrganizations(session) : []
  const org = organizations.find(item => item.id === search.get("org")) ?? organizations[0]
  const [review, setReview] = useState<EvaluationReview | null>(null)
  const [loadError, setLoadError] = useState("")
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState("")
  const [downloading, setDownloading] = useState(false)
  const { language } = useLanguage()
  const formatWhen = whenIn(language)
  const [comment, setComment] = useState("")
  const [confirmApprove, setConfirmApprove] = useState(false)

  useEffect(() => {
    if (!org) return
    let cancelled = false
    reviewApi.get(org.id, evaluationId)
      .then(found => { if (!cancelled) setReview(found) })
      .catch(cause => { if (!cancelled) setLoadError(message(cause, msg("The form couldn't be loaded."))) })
    return () => { cancelled = true }
  }, [org, evaluationId])

  const form = useMemo(() => (review ? toForm(review.structure, language) : null), [review, language])

  if (!org) return null
  const breadcrumb = [{ label: t("Evaluations"), to: "/admin/evaluations" }, { label: review?.person.display_name ?? t("Review") }]
  if (!review || !form) {
    return <WorkspaceLayout breadcrumb={breadcrumb}>{() => <div className="dashboard-content">
      <div className="page-heading"><div><h1>{t("Review")}</h1></div></div>
      {loadError ? <p className="form-error-summary" role="alert">{t(loadError)} <Button variant="link" onClick={() => navigate("/admin/evaluations")}>{t("Back to Evaluations")}</Button></p> : <p role="status">{t("Loading the form…")}</p>}
    </div>}</WorkspaceLayout>
  }

  const approvedOnly = byItem(review.entries.filter(entry => entry.status === "approved"))
  const score = formScore(form, approvedOnly)
  const counts = { approved: 0, rejected: 0, submitted: 0 }
  for (const entry of review.entries) counts[entry.status]++
  const grouped = byItem(review.entries)

  async function act(action: () => Promise<EvaluationReview>) {
    setBusy(true)
    try {
      setReview(await action())
      setActionError("")
      return null
    } catch (cause) {
      const failure = message(cause, t("That didn't work. Try again."))
      setActionError(failure)
      return failure
    } finally {
      setBusy(false)
    }
  }
  const decide = (entry: ReviewEntry, decision: "approved" | "rejected" | "submitted", text?: string) =>
    act(() => reviewApi.decide(org.id, review.id, entry.id, decision, text))

  const approved = review.review_state === "approved"

  return <WorkspaceLayout breadcrumb={breadcrumb}>{() => <div className="dashboard-content evaluation-page">
    <div className="page-heading">
      <div><h1>{review.person.display_name}</h1><p>{t("{period} · {form} · submitted {date}", { period: review.period.name, form: localName(review.form_name, language), date: formatWhen(review.submitted_at) })}</p></div>
      <div className="evaluation-actions">
        <Button variant="outline" className="dashboard-button" disabled={downloading} onClick={() => {
          setDownloading(true)
          setActionError("")
          downloadEvaluation(review, language, t)
            .catch(() => setActionError(t("The Excel file couldn't be made. Try again.")))
            .finally(() => setDownloading(false))
        }}><Download />{downloading ? t("Preparing…") : t("Download (Excel)")}</Button>
        <span className={`status-badge ${approved ? "status-active" : review.review_state === "returned" ? "status-rejected" : "status-submitted"}`}>
          {approved ? t("Approved") : review.review_state === "returned" ? t("Returned") : review.state === "updating" ? t("Being updated") : t("Waiting for review")}
        </span>
      </div>
    </div>
    {actionError && <p className="form-error-summary" role="alert">{t(actionError)}</p>}
    {approved
      ? <div className="evaluation-banner evaluation-banner-info"><Icon name="imgIconCheck" /><div><p>{t("Approved: final score {points}", { points: pts(review.final_score ?? 0) })}</p><small>{review.review_comment ? t("By {name} on {date}. “{comment}” The form is locked.", { name: review.reviewed_by ?? "", date: formatWhen(review.reviewed_at!), comment: review.review_comment }) : t("By {name} on {date}. The form is locked.", { name: review.reviewed_by ?? "", date: formatWhen(review.reviewed_at!) })}</small></div></div>
      : review.state === "updating"
        ? <div className="evaluation-banner evaluation-banner-info"><Icon name="imgIconUnlock" /><div><p>{t("{name} is changing their form", { name: review.person.display_name })}</p><small>{t("You're seeing what they sent on {date}. You can decide on entries now; approve or return the form once they resubmit.", { date: formatWhen(review.submitted_at) })}</small></div></div>
        : review.review_state === "returned"
          ? <div className="evaluation-banner"><Icon name="imgIconAlert" /><div><p>{t("Returned to {name}", { name: review.person.display_name })}</p><small>{t("By {name} on {date}: “{comment}” Waiting for them to resubmit.", { name: review.reviewed_by ?? "", date: formatWhen(review.reviewed_at!), comment: review.review_comment ?? "" })}</small></div></div>
          : null}

    <div className="evaluation-columns">
      <div className="evaluation-records">
        {form.parts.map(part => {
          const items = part.items.filter(item => grouped[item.id]?.length)
          return <section key={part.id} className="review-part" aria-label={part.name}>
            <div className="evaluation-part-header">
              <div><h2>{part.numeral && `${part.numeral}. `}{part.name}</h2>{part.rule && <p>{t(part.rule)}</p>}</div>
              <div className="evaluation-part-score"><strong>{pts(score.scores.find(s => s.part.id === part.id)?.counted ?? 0)}</strong><span>{part.min !== undefined ? t("approved · at least {min}", { min: part.min }) : t("approved")}</span></div>
            </div>
            {items.length === 0 ? <p className="send-muted review-empty">{t("No entries in this part.")}</p> : items.map(item => (
              <section key={item.id} className="evaluation-record" aria-labelledby={`review-${item.id}`}>
                <div className="evaluation-record-header">
                  <span className="evaluation-record-icon"><Icon name={item.icon} /></span>
                  <div className="evaluation-record-title"><h2 id={`review-${item.id}`}>{item.code && <span className="evaluation-record-code">{item.code}</span>}{item.name}</h2>{item.hint && <small>{t("Asked for: {hint}", { hint: t(item.hint) })}</small>}</div>
                  <div className="evaluation-subtotal"><p>{item.variablePoints ? t("Points per entry") : t("{points} per entry", { points: pts(item.points) })}{item.maxPoints !== undefined && ` · ${t("max {max}", { max: pts(item.maxPoints) })}`}</p></div>
                </div>
                {item.variablePoints && <p className="review-rule"><strong>{t("How points are worked out:")}</strong> {t(item.variablePoints)}</p>}
                {grouped[item.id].map(entry => <EntryReview key={entry.id} entry={entry} record={item} orgId={org.id} review={review} busy={busy} onDecide={(decision, text) => decide(entry, decision, text)} />)}
              </section>
            ))}
          </section>
        })}
      </div>

      <aside className="evaluation-summary" aria-label={t("Review summary")}>
        <section className="dashboard-card"><h2>{approved ? t("Final score") : t("Approved so far")}</h2>
          <div className="evaluation-score"><strong>{Number.isInteger(review.score) ? review.score : review.score.toFixed(1)}</strong><span>{form.totalMinimum !== undefined ? t("pts of at least {n}", { n: form.totalMinimum }) : t("pts")}</span></div>
          {form.totalMinimum !== undefined && <progress value={Math.min(review.score, form.totalMinimum)} max={form.totalMinimum} aria-label={t("Approved points towards the minimum")} />}
          <dl className="evaluation-parts">{score.scores.map(({ part, counted }) => (
            <div key={part.id}><dt>{[part.numeral, part.name].filter(Boolean).join(". ")}</dt><dd><span className={part.min === undefined || counted >= part.min ? undefined : "evaluation-short"}>{pts(counted)}</span><small>{part.min !== undefined ? t("min {min}", { min: part.min }) : part.cap !== undefined ? t("max {cap}", { cap: part.cap }) : ""}</small></dd></div>
          ))}</dl>
          <small>{t("Only approved entries count, within each item's and part's limits.")}</small>
        </section>
        <section className="dashboard-card review-decision"><h2>{t("Entries")}</h2>
          <p className="evaluation-check">{t("{n} sent · {approved} approved · {rejected} rejected · {submitted} waiting", { n: review.entries.length, approved: counts.approved, rejected: counts.rejected, submitted: counts.submitted })}</p>
          {!approved && <>
            <hr />
            <h2>{t("Your decision")}</h2>
            <div className="form-field">
              <label htmlFor="review-comment">{t("Comment for {name}", { name: review.person.display_name })}</label>
              <textarea id="review-comment" className="form-control" rows={3} maxLength={2000} value={comment} placeholder={t("Needed when you return the form; optional when you approve it.")} onChange={event => setComment(event.target.value)} />
            </div>
            <Button className="dashboard-button" disabled={busy || !review.can_finish || counts.submitted > 0} onClick={() => setConfirmApprove(true)}><Check />{t("Approve evaluation")}</Button>
            {counts.submitted > 0 && <small>{t(counts.submitted === 1 ? "Approve or reject every entry first: {n} still needs a decision." : "Approve or reject every entry first: {n} still need a decision.", { n: counts.submitted })}</small>}
            <Button variant="outline" className="dashboard-button" disabled={busy || !review.can_finish || !comment.trim()}
              onClick={() => void act(() => reviewApi.finish(org.id, review.id, "returned", comment.trim())).then(failure => { if (!failure) setComment("") })}>
              <RotateCcw />{t("Return to researcher")}
            </Button>
            {!review.can_finish && review.state === "updating" && <small>{t("They're changing their form; you can decide once they resubmit.")}</small>}
          </>}
        </section>
      </aside>
    </div>

    <ConfirmDialog
      open={confirmApprove}
      title={t("Approve {name}'s evaluation?", { name: review.person.display_name })}
      description={t("The final score is {points}. This is final: the form is locked for them and for you.", { points: pts(review.score) })}
      confirmLabel={t("Approve evaluation")}
      onConfirm={() => { setConfirmApprove(false); void act(() => reviewApi.finish(org.id, review.id, "approved", comment.trim())).then(failure => { if (!failure) setComment("") }) }}
      onCancel={() => setConfirmApprove(false)}
    />
  </div>}</WorkspaceLayout>
}
