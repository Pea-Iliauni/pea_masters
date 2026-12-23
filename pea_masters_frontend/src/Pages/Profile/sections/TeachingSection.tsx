import { shortDate } from "@/lib/i18n/dates"
import { useLanguage } from "@/lib/language-context"
import { useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { Check, Info, RefreshCw, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { KeywordInput } from "@/components/forms/KeywordInput"
import "@/components/forms/forms.css"
import { ApiError } from "@/lib/api"
import { useStore } from "@/lib/store"
import { retryProfileData, saveTeaching, savedTeachingCourses, savedTeachingInterests, useProfileData } from "../profile-data"
import { ARGUS_CONNECTED, lastSynced, programmes, students } from "../teaching/argus"
import { SectionLoading } from "./SectionLoading"
import "../teaching/TeachingPage.css"

/** Teaching: interests and courses the person enters; programmes and supervised students imported from Argus. */
export function TeachingSection() {
  const t = useT()
  const status = useProfileData()
  if (status !== "ready") return <SectionLoading id="teaching" title={t("Teaching")} status={status} onRetry={retryProfileData} />
  return <TeachingEditor />
}

function TeachingEditor() {
  const t = useT()
  const { language } = useLanguage()
  const savedInterests = useStore(savedTeachingInterests)
  const savedCourses = useStore(savedTeachingCourses)
  const [interests, setInterests] = useState(savedInterests)
  const [courses, setCourses] = useState(savedCourses)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const same = (a: string[], b: string[]) => a.join("\n") === b.join("\n")
  const dirty = !same(interests, savedInterests) || !same(courses, savedCourses)

  // Saved from elsewhere (the faculty page import): show it, unless the person has unsaved changes here
  const shown = useRef({ interests: savedInterests, courses: savedCourses })
  useEffect(() => {
    const before = shown.current
    shown.current = { interests: savedInterests, courses: savedCourses }
    setInterests(current => (same(current, before.interests) ? savedInterests : current))
    setCourses(current => (same(current, before.courses) ? savedCourses : current))
  }, [savedInterests, savedCourses])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  // Warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await saveTeaching({ interests, courses })
      setInterests(saved.interests)
      setCourses(saved.courses)
      setNotice(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setNotice(false), 4000)
    } catch (cause) {
      setError(cause instanceof ApiError ? t(cause.message) : t("Your teaching details couldn't be saved. Try again."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section id="teaching" className="profile-section" aria-labelledby="teaching-heading">
      <div className="section-heading">
        <div>
          <h2 id="teaching-heading">{t("Teaching")}</h2>
          <p>{t("Interests and courses are entered by you; programmes and supervised students come from Argus.")}</p>
        </div>
        <div className="page-actions">
          <span className="save-status" role="status">{notice && !dirty && <><Check aria-hidden="true" />{t("Changes saved")}</>}</span>
          <Button className="dashboard-button" disabled={!dirty || saving} onClick={() => void save()}><Save />{saving ? t("Saving…") : t("Save")}</Button>
        </div>
      </div>

      {error && <p className="form-error-summary" role="alert">{error}</p>}
      <div className="dashboard-card teaching-card">
        <div className="card-heading">
          <h3 id="teaching-interests-heading">{t("Teaching interests")}</h3>
          <span className="card-meta">{t("Free text keywords")}</span>
        </div>
        <KeywordInput id="teaching-interests" keywords={interests} onChange={next => { setInterests(next); setNotice(false) }} label={t("Teaching interests")} inputLabel={t("New teaching interest")} emptyText={t("No keywords yet. Add the subjects you teach or would like to teach.")} />
      </div>

      <div className="dashboard-card teaching-card">
        <div className="card-heading">
          <h3 id="teaching-courses-heading">{t("Courses")}</h3>
          <span className="card-meta">{t("The courses you teach now")}</span>
        </div>
        <KeywordInput id="teaching-courses" maxItems={60} maxLength={200} keywords={courses} onChange={next => { setCourses(next); setNotice(false) }} label={t("Courses")} inputLabel={t("New course")} emptyText={t("No courses yet. Add the courses you teach, or import them from your faculty page.")} />
      </div>

      <div className="dashboard-card teaching-card">
        <div className="card-heading"><h3>{t("Coordinated programmes & modules")}</h3></div>
        <div className="info-banner">
          <Info aria-hidden="true" />
          <div>
            <p>{ARGUS_CONNECTED ? t("This list is imported automatically") : t("Coming from Argus")}</p>
            <small>{ARGUS_CONNECTED ? t("Programmes and modules are pulled from Argus. If something is missing, contact your admin.") : t("Programmes, modules and supervised students will be imported from Argus once PEA is connected to it.")}</small>
          </div>
        </div>
        <div className="data-table-wrap">
          <table className="data-table programmes-table">
            <thead>
              <tr><th scope="col">{t("Module / Programme")}</th><th scope="col">{t("Level")}</th><th scope="col">{t("Year")}</th><th scope="col">{t("ECTS")}</th></tr>
            </thead>
            <tbody>
              {programmes.length === 0
                ? <tr><td colSpan={4} className="data-table-empty">{t("No programmes imported yet.")}</td></tr>
                : programmes.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.level}</td><td>{item.year}</td><td>{item.ects}</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dashboard-card teaching-card">
        <div className="card-heading">
          <h3>{t("Supervised students")}</h3>
          {lastSynced && <span className="sync-pill"><RefreshCw aria-hidden="true" />{t("Synced from Argus · {date}", { date: shortDate(new Date(lastSynced), language) })}</span>}
        </div>
        <div className="data-table-wrap">
          <table className="data-table students-table">
            <thead>
              <tr><th scope="col">{t("Student")}</th><th scope="col">{t("Level")}</th><th scope="col">{t("Thesis title")}</th><th scope="col">{t("Status")}</th></tr>
            </thead>
            <tbody>
              {students.length === 0
                ? <tr><td colSpan={4} className="data-table-empty">{t("No supervised students imported yet.")}</td></tr>
                : students.map(student => (
                  <tr key={student.id}>
                    <td>{student.name}</td>
                    <td>{student.level}</td>
                    <td>{student.thesis}</td>
                    <td><span className={`status-badge status-${student.status.toLowerCase()}`}>{t(student.status)}</span></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
