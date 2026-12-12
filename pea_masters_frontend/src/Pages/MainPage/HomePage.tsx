import { useEffect, useState, type ReactNode } from "react"
import { useNavigate } from "react-router"
import { ContentScrollbar } from "@/components/layout/ContentScrollbar"
import { WorkspaceSidebarProvider } from "@/components/layout/WorkspaceSidebarProvider"
import { AppTopbar } from "@/components/layout/AppTopbar"
import { AppSidebar, DashboardIcon as Icon } from "@/components/ui/app-sidebar"
import { Button } from "@/components/ui/button"
import { EvaCard } from "@/components/eva/EvaCard"
import { api } from "@/lib/api"
import { peopleOrganizations, useSession } from "@/lib/auth"
import { myEvaluationsApi, type EntryRef, type EvaluationPeriod, type MyEvaluationBrief } from "@/lib/evaluations"
import { openNotifications, timeAgo, toneOf, useNotifications } from "@/lib/notifications"
import { useT, type T } from "@/lib/i18n"
import { shortDate } from "@/lib/i18n/dates"
import { notificationInGeorgian } from "@/lib/i18n/notifications-ka"
import { useLanguage, type Language } from "@/lib/language-context"
import { localName } from "@/lib/people"
import { useIdentity, useMyProfile } from "@/lib/profile"
import { dayLabel, daysUntil, tbilisiToday, type EvaluationLinkState } from "@/Pages/EvaluationForm/evaluation-model"
import "./HomePage.css"

type QueueRow = { organization_id: string; period: EvaluationPeriod; sent: number; submitted: number; to_review: number }
type Tone = "warning" | "danger" | "success" | "info"

const pointsIn = (t: T) => (value: number) => t("{n} pts", { n: Number.isInteger(value) ? value : value.toFixed(1) })

function greeting(t: T, name: string) {
  const hour = new Date().getHours()
  return hour >= 5 && hour < 12 ? t("Good morning, {name}", { name }) : hour >= 12 && hour < 18 ? t("Good afternoon, {name}", { name }) : t("Good evening, {name}", { name })
}

function Card({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`dashboard-card ${className}`}><div className="card-heading"><h2>{title}</h2>{action}</div>{children}</section>
}

function Progress({ value, label, warning = false }: { value: number; label: string; warning?: boolean }) {
  const shown = Math.max(0, Math.min(100, value))
  return <div className={`dashboard-progress ${warning ? "warning" : ""}`} role="progressbar" aria-label={label} aria-valuenow={Math.round(shown)} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${shown}%` }} /></div>
}

const toneIcons: Record<string, string> = { danger: "imgIconAlert2", warning: "imgIconClock", success: "imgIconCheck", info: "imgIconMail", brand: "imgIconFile1" }

/** The newest three notifications; the bell has the rest */
function NotificationList() {
  const t = useT()
  const { language } = useLanguage()
  const { items, loaded } = useNotifications()
  if (loaded && items.length === 0) return <p className="dashboard-muted">{t("No notifications yet. Forms sent to you, review decisions and deadline reminders appear here.")}</p>
  return <div className="notification-list">{items.slice(0, 3).map(item => {
    const tone = toneOf[item.kind] ?? "info"
    return <div className="notification-row" key={item.id}><span className={`icon-tile ${tone}`}><Icon name={toneIcons[tone]} /></span><div><p>{language === "KA" ? notificationInGeorgian(item.kind, item.title, item.detail).title : item.title}{!item.read && <span className="notification-unread" aria-label={t("Unread")} />}</p><small>{timeAgo(item.at, t)}</small></div></div>
  })}</div>
}

/** What the evaluation's state means for the person, in one line: status label, banner and its tone */
function describe(evaluation: MyEvaluationBrief, t: T, language: Language) {
  const { period } = evaluation
  const pts = pointsIn(t)
  const date = dayLabel(period.ends_on, language)
  const name = { period: period.name }
  const comment = evaluation.review_comment ?? ""
  const submitted = evaluation.submitted_at !== null
  if (evaluation.review_state === "approved") {
    return { status: t("Approved"), tone: "success" as Tone, title: t("Your evaluation was approved: final score {points}", { points: pts(evaluation.final_score ?? 0) }), detail: t("{period}. Only approved entries count towards the final score.", name), action: t("View form") }
  }
  if (period.status === "upcoming") {
    return { status: t("Not open yet"), tone: "info" as Tone, title: t("{period} opens on {date}", { ...name, date: dayLabel(period.starts_on, language) }), detail: t("You can fill in and submit your form from then until {date}.", { date }), action: t("Have a look") }
  }
  if (period.status === "closed") {
    return submitted
      ? { status: evaluation.review_state === "returned" ? t("Returned") : t("Submitted"), tone: "info" as Tone, title: t("{period} has ended", name), detail: evaluation.review_state === "returned" ? t("Your form was returned: “{comment}” Contact your coordinator about what happens next.", { comment }) : t("Your form is submitted and waits for your coordinator's review."), action: t("View form") }
      : { status: t("Not submitted"), tone: "danger" as Tone, title: t("{period} has ended", name), detail: t("Your form wasn't submitted before the deadline. Contact your coordinator if something needs to change."), action: t("View form") }
  }
  if (evaluation.review_state === "returned" && evaluation.state === "submitted") {
    return { status: t("Returned"), tone: "danger" as Tone, title: t("Your coordinator returned your form"), detail: t("“{comment}” Fix it and resubmit it before {date}.", { comment, date }), action: t("Fix it") }
  }
  if (evaluation.state === "updating") {
    return { status: t("Updating"), tone: "warning" as Tone, title: t("You're updating your submitted form"), detail: t("Your coordinator still sees the version you sent. Resubmit before {date}.", { date }), action: t("Continue") }
  }
  if (submitted) {
    const sent = shortDate(new Date(evaluation.submitted_at!), language, false)
    return { status: t("Submitted"), tone: "info" as Tone, title: t("Submitted on {date}: waiting for review", { date: sent }), detail: t("You can still update and resubmit it until {date}.", { date }), action: t("View form") }
  }
  return { status: t("Draft"), tone: "warning" as Tone, title: t("{period} is open: your form is still a draft", name), detail: t("Submit it before the end of {date}.", { date }), action: t("Continue") }
}

/** The part of the period that has gone by, for the progress bar */
function elapsed(period: EvaluationPeriod) {
  const start = Date.parse(`${period.starts_on}T00:00:00Z`)
  const end = Date.parse(`${period.ends_on}T00:00:00Z`) + 86_400_000
  const now = Date.parse(`${tbilisiToday()}T12:00:00Z`)
  return end > start ? ((now - start) / (end - start)) * 100 : 100
}

export function HomePage() {
  const t = useT()
  const { language } = useLanguage()
  const pts = pointsIn(t)
  const day = (iso: string) => dayLabel(iso, language)
  const partName = (part: { name: string; name_ka: string }) => localName({ en: part.name, ka: part.name_ka }, language)
  const navigate = useNavigate()
  const session = useSession()
  const identity = useIdentity()
  const { profile } = useMyProfile()
  const firstName = session?.name.split(/\s+/)[0] ?? ""
  const isStaff = session ? peopleOrganizations(session).length > 0 : false
  const [evaluations, setEvaluations] = useState<MyEvaluationBrief[] | null>(null)
  const [queue, setQueue] = useState<QueueRow[]>([])
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    myEvaluationsApi.list()
      .then(found => { if (!cancelled) setEvaluations(found) })
      .catch(() => { if (!cancelled) { setEvaluations([]); setLoadFailed(true) } })
    if (isStaff) api<QueueRow[]>("/me/review-queue").then(found => { if (!cancelled) setQueue(found) }).catch(() => undefined)
    return () => { cancelled = true }
  }, [isStaff])

  /** Opens the evaluation form, with this entry's edit dialog open */
  const openEntry = (ref: EntryRef | null) => {
    const state: EvaluationLinkState | undefined = ref ? { edit: { recordId: ref.item_id, entryId: ref.entry_id } } : undefined
    navigate("/evaluation-form", { state })
  }
  const current = evaluations ? evaluations.find(item => item.period.status === "open") ?? evaluations[0] : undefined
  const state = current ? describe(current, t, language) : null
  const daysLeft = current ? daysUntil(current.period.ends_on) : 0
  const open = current?.period.status === "open"
  const editable = open && current?.review_state !== "approved" && current?.state !== "submitted"
  const shortfalls = current && editable ? current.parts.filter(part => part.min !== null && part.score < part.min) : []
  const toReview = queue.reduce((sum, row) => sum + row.to_review, 0)

  const attention: { tone: Tone; title: string; detail: string; label: string; onClick: () => void }[] = []
  if (current && current.review_state !== "approved") {
    if (current.review_state === "returned" && current.state === "submitted" && open) attention.push({ tone: "danger", title: t("Your form was returned"), detail: `“${current.review_comment}”`, label: t("Fix it"), onClick: () => navigate("/evaluation-form") })
    if (current.rejected > 0) attention.push({ tone: "danger", title: t(current.rejected === 1 ? "{n} entry was rejected" : "{n} entries were rejected", { n: current.rejected }), detail: t("Fix them and resubmit, or hide them if you'd rather not send them."), label: t("Fix"), onClick: () => openEntry(current.first_rejected) })
    if (current.missing_files > 0 && open) attention.push({ tone: "warning", title: t(current.missing_files === 1 ? "{n} entry has no evidence" : "{n} entries have no evidence", { n: current.missing_files }), detail: t("Attach a PDF or image, or your coordinator may reject them."), label: t("Add file"), onClick: () => openEntry(current.first_missing_file) })
    for (const part of shortfalls) attention.push({ tone: "warning", title: t("{part}: {points} of the {n} needed", { part: partName(part), points: pts(part.score), n: part.min ?? 0 }), detail: t("Add more entries to this part before you submit."), label: t("Add entries"), onClick: () => navigate("/evaluation-form") })
    if (editable && daysLeft <= 7) attention.push({ tone: "warning", title: daysLeft === 0 ? t("Today is the last day") : t(daysLeft === 1 ? "{n} day left" : "{n} days left", { n: daysLeft }), detail: t(current.state === "updating" ? "Resubmit your form before the end of {date}." : "Submit your form before the end of {date}.", { date: day(current.period.ends_on) }), label: t("Open form"), onClick: () => navigate("/evaluation-form") })
  }
  if (profile?.identifiers.orcid && !profile.orcid_verified) attention.push({ tone: "warning", title: t("Connect your ORCID iD"), detail: t("It was typed in. Sign in to ORCID to show it's really yours."), label: t("Connect"), onClick: () => navigate("/profile#identifiers") })
  if (toReview > 0) attention.push({ tone: "warning", title: t(toReview === 1 ? "{n} form waits for your review" : "{n} forms wait for your review", { n: toReview }), detail: queue.filter(row => row.to_review).map(row => `${row.period.name}: ${row.to_review}`).join(" · "), label: t("Review"), onClick: () => navigate("/admin/evaluations") })

  return (
    <WorkspaceSidebarProvider>
      <AppSidebar onNavigate={() => undefined} />
      <main className="dashboard-main">
        <AppTopbar><span>{t("Dashboard")}</span></AppTopbar>
        <div className="dashboard-content">
          <div className="page-heading"><div><h1>{greeting(t, firstName)}</h1><p>{[identity.department, identity.position, identity.faculty].filter(Boolean).join(" · ") || identity.organization}</p></div><Button variant="outline" className="dashboard-button" onClick={() => navigate("/cv-builder", { state: { download: true } })}><Icon name="imgIconDownload" />{t("Download CV")}</Button></div>

          {evaluations === null ? <p role="status">{t("Loading your evaluation…")}</p> : state && current ? <>
            <section className={`evaluation-banner tone-${state.tone}`}><Icon name={state.tone === "success" ? "imgIconCheck" : state.tone === "danger" ? "imgIconAlert1" : state.tone === "info" ? "imgIconClock" : "imgIconAlert"} /><div><p>{state.title}</p><small>{state.detail}</small></div><Button onClick={() => navigate("/evaluation-form")}>{state.action}</Button></section>
            <div className="dashboard-stats">
              <section className="stat-card"><div className="stat-heading"><h2>{t("Evaluation status")}</h2><span className="icon-tile neutral"><Icon name="imgIconFile1" /></span></div><p className="stat-value">{state.status}</p><small>{localName(current.form_name, language)}</small></section>
              <section className="stat-card"><div className="stat-heading"><h2>{t("Entries")}</h2><span className="icon-tile brand"><Icon name="imgIconChart" /></span></div><p className="stat-value">{current.entries}</p><small>{current.missing_files ? t("{n} without evidence", { n: current.missing_files }) : current.entries ? t("All with evidence") : t("None added yet")}</small></section>
              <section className="stat-card"><div className="stat-heading"><h2>{current.review_state === "approved" ? t("Final score") : t("Score so far")}</h2><span className="icon-tile warning"><Icon name="imgIconStar" /></span></div><p className="stat-value">{pts(current.review_state === "approved" ? current.final_score ?? 0 : current.score)}</p><small>{current.total_minimum !== null ? t("At least {n} needed", { n: current.total_minimum }) : t("Counted after approval")}</small></section>
              <section className="stat-card"><div className="stat-heading"><h2>{t("Time left")}</h2><span className="icon-tile danger"><Icon name="imgIconClock" /></span></div><p className="stat-value">{current.period.status === "closed" ? t("Closed") : current.period.status === "upcoming" ? t("Not open") : daysLeft === 0 ? t("Last day") : t(daysLeft === 1 ? "{n} day" : "{n} days", { n: daysLeft })}</p><small>{t(current.deadline_extended ? "Deadline {date} (extended for you)" : "Deadline {date}", { date: day(current.period.ends_on) })}</small></section>
            </div>
          </> : (loadFailed || !isStaff) && (
            <section className="evaluation-banner tone-info"><Icon name="imgIconClock" /><div><p>{t(loadFailed ? "Your evaluation couldn't be loaded" : "No evaluation form yet")}</p><small>{t(loadFailed ? "Try again in a moment." : "Your coordinator sends it when an evaluation period starts. It appears here and under the bell.")}</small></div></section>
          )}

          <div className="dashboard-columns">
            <div className="dashboard-stack">
              <EvaCard />
              {current && (
                <Card title={t("Evaluation progress")} action={<Button variant="ghost" className="soft-button" onClick={() => navigate("/evaluation-form")}>{t("Open form")}<Icon name="imgIconChevR" /></Button>}>
                  <div className="progress-list">{current.parts.map(part => {
                    const target = part.min ?? part.cap
                    return <div key={part.id}>
                      <div className="progress-label"><span>{[part.numeral, partName(part)].filter(Boolean).join(". ")}</span><small>{part.min !== null ? t("{points} of at least {n}", { points: pts(part.score), n: part.min }) : part.cap !== null ? t("{points} (counts up to {n})", { points: pts(part.score), n: part.cap }) : pts(part.score)}</small></div>
                      {target ? <Progress value={(part.score / target) * 100} label={partName(part)} warning={part.min !== null && part.score < part.min} /> : null}
                    </div>
                  })}</div>
                </Card>
              )}
              <Card title={t("Needs your attention")}>
                {attention.length === 0
                  ? <p className="dashboard-muted">{t("Nothing needs your attention right now.")}</p>
                  : <div className="attention-list">{attention.map(item => (
                    <div key={item.title} className={`attention-row ${item.tone}`}><Icon name={item.tone === "danger" ? "imgIconAlert1" : "imgIconClock1"} /><div><p>{item.title}</p><small>{item.detail}</small></div><Button variant="outline" className={item.tone === "danger" ? "danger-button" : undefined} onClick={item.onClick}>{item.label}</Button></div>
                  ))}</div>}
              </Card>
            </div>
            <div className="dashboard-stack">
              {current && (
                <Card title={t("Evaluation period")}><div className="period-content">
                  <div className="period-title"><span className={`open-badge status-${current.period.status}`}><Icon name="imgDot" />{current.period.status === "open" ? t("Open") : current.period.status === "upcoming" ? t("Upcoming") : t("Closed")}</span><span>{current.period.name}</span></div>
                  <small>{t(current.deadline_extended ? "Opens {from} · Closes {to} (extended for you) · publications from {years}" : "Opens {from} · Closes {to} · publications from {years}", {
                    from: day(current.period.starts_on), to: day(current.period.ends_on),
                    years: current.period.publication_from === current.period.publication_to ? current.period.publication_from : `${current.period.publication_from}–${current.period.publication_to}`,
                  })}</small>
                  {current.period.status === "open" && <Progress warning value={elapsed(current.period)} label={t("Evaluation period elapsed")} />}
                  <Button className="dashboard-button w-full" onClick={() => navigate("/evaluation-form")}><Icon name="imgIconFile2" />{editable ? t("Continue evaluation") : t("Open evaluation form")}</Button>
                </div></Card>
              )}
              {isStaff && (
                <Card title={t("To review")} action={<button className="text-action" onClick={() => navigate("/admin/evaluations")}>{t("Evaluations")}</button>}>
                  {queue.length === 0
                    ? <p className="dashboard-muted">{t("No forms sent for an open period yet.")}</p>
                    : <div className="progress-list">{queue.map(row => (
                      <div key={`${row.organization_id}-${row.period.id}`}>
                        <div className="progress-label"><span>{row.period.name}</span><small>{t(row.to_review ? "{n} of {total} submitted · {waiting} to review" : "{n} of {total} submitted", { n: row.submitted, total: row.sent, waiting: row.to_review })}</small></div>
                        <Progress value={row.sent ? (row.submitted / row.sent) * 100 : 0} label={t("{period}: submitted", { period: row.period.name })} />
                      </div>
                    ))}</div>}
                </Card>
              )}
              <Card title={t("Notifications")} action={<button className="text-action" onClick={() => openNotifications(true)}>{t("View all")}</button>}><NotificationList /></Card>
              <Card title={t("Quick actions")} className="quick-actions">
                <Button variant="outline" className="dashboard-button w-full" onClick={() => navigate("/profile")}><Icon name="imgIconUser1" />{t("Update my profile")}</Button>
                <Button variant="outline" className="dashboard-button w-full" onClick={() => navigate("/cv-builder")}><Icon name="imgIconBook1" />{t("Build a CV")}</Button>
                <Button variant="outline" className="dashboard-button w-full" onClick={() => navigate("/evaluation-form")}><Icon name="imgIconFile1" />{t("Evaluation form")}</Button>
              </Card>
            </div>
          </div>
        </div>
        <ContentScrollbar />
      </main>
    </WorkspaceSidebarProvider>
  )
}
