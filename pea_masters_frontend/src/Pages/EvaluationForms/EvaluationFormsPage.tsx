import { msg, useT } from "@/lib/i18n"
import { useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router"
import { Check, Copy, Eye, FileText, Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceLayout } from "@/components/layout/WorkspaceLayout"
import { ApiError } from "@/lib/api"
import { peopleOrganizations, useSession } from "@/lib/auth"
import { formsApi, type FormSummary } from "@/lib/evaluations"
import { shortDate } from "@/lib/i18n/dates"
import { useLanguage } from "@/lib/language-context"
import { localName } from "@/lib/people"
import { ConfirmSheet } from "@/Pages/People/ConfirmSheet"
import { editorPath } from "./editor-path"
import { countLabel } from "./form-draft"
import "@/components/forms/forms.css"
import "@/Pages/People/PeoplePage.css"
import "./EvaluationForms.css"


/**
 * Admins and Coordinators: the forms they can send to researchers. The built-in ISU form can be viewed and copied;
 * a coordinator's own forms can be changed by them and by the organization's Admins.
 */
export function EvaluationFormsPage() {
  const t = useT()
  const session = useSession()
  const navigate = useNavigate()
  const { language } = useLanguage()
  const formatDate = (iso: string | null) => (iso ? shortDate(new Date(iso), language) : "")
  const organizations = session ? peopleOrganizations(session) : []
  const [orgId, setOrgId] = useState(organizations[0]?.id ?? "")
  const org = organizations.find(item => item.id === orgId) ?? organizations[0]

  const [forms, setForms] = useState<FormSummary[] | null>(null)
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState<FormSummary | null>(null)
  const [notice, setNotice] = useState("")
  const noticeTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  const load = useCallback(async () => {
    if (!org) return
    try {
      setForms(await formsApi.list(org.id))
      setError("")
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : msg("The forms couldn't be loaded."))
    }
  }, [org])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server when the page opens
  useEffect(() => { void load() }, [load])

  if (!org) return null // RequireStaff only lets Admins and Coordinators in

  const isAdmin = session?.isRoot || org.roles.includes("admin")
  const builtIn = forms?.filter(form => form.built_in) ?? []
  const custom = forms?.filter(form => !form.built_in) ?? []

  function row(form: FormSummary) {
    const name = localName(form.name, language)
    const other = language === "KA" ? form.name.en : form.name.ka
    return (
      <tr key={form.id}>
        <td>
          <div className="person-name">
            <button type="button" className="form-list-name" onClick={() => navigate(editorPath(org!.id, form.id))}>{name}</button>
            {other && other !== name && <small lang={language === "KA" ? "en" : "ka"}>{other}</small>}
          </div>
        </td>
        <td className="nowrap">{countLabel(form.parts, form.items, t)}</td>
        <td>{form.built_in ? <span className="role-chip">{t("Built in")}</span> : form.owner?.name}</td>
        <td className="nowrap">{form.built_in ? "" : formatDate(form.updated_at)}</td>
        <td>
          <div className="row-actions">
            {form.can_edit
              ? <Button variant="outline" size="icon" className="icon-button" aria-label={t("Edit {name}", { name })} title={t("Edit")} onClick={() => navigate(editorPath(org!.id, form.id))}><Pencil /></Button>
              : <Button variant="outline" size="icon" className="icon-button" aria-label={t("View {name}", { name })} title={t("View")} onClick={() => navigate(editorPath(org!.id, form.id))}><Eye /></Button>}
            <Button variant="outline" size="icon" className="icon-button" aria-label={t("Make a copy of {name}", { name })} title={t("Make a copy")} onClick={() => navigate(editorPath(org!.id, "new", form.id))}><Copy /></Button>
            {form.can_edit && <Button variant="outline" size="icon" className="icon-button danger" aria-label={t("Remove {name}", { name })} title={t("Remove")} onClick={() => setRemoving(form)}><Trash2 /></Button>}
          </div>
        </td>
      </tr>
    )
  }

  return (
    <WorkspaceLayout breadcrumb={[{ label: t("Evaluation forms") }]}>
      {() => (
        <div className="dashboard-content">
          <div className="page-heading">
            <div>
              <h1>{t("Evaluation forms")}</h1>
              <p>{t("The forms you send to researchers. The built-in ISU form can't be changed: make a copy and adapt it.")}</p>
            </div>
            <div className="page-actions">
              <span className="save-status" role="status">{notice && <><Check aria-hidden="true" />{notice}</>}</span>
              {organizations.length > 1 && (
                <select className="form-control org-select" aria-label={t("Organization")} value={org.id} onChange={event => { setForms(null); setOrgId(event.target.value) }}>
                  {organizations.map(item => <option key={item.id} value={item.id}>{localName(item.name, language)}</option>)}
                </select>
              )}
              <Button className="dashboard-button" onClick={() => navigate(editorPath(org.id, "new"))}><Plus />{t("New form")}</Button>
            </div>
          </div>

          {error && <p className="form-error-summary" role="alert">{t(error)} <Button variant="link" onClick={() => void load()}>{t("Try again")}</Button></p>}
          {forms === null && !error && <p role="status">{t("Loading forms…")}</p>}
          {forms !== null && (
            <section className="dashboard-card" aria-labelledby="forms-heading">
              <div className="card-heading">
                <div>
                  <h2 id="forms-heading">{isAdmin ? t("Forms in this organization") : t("Your forms")}</h2>
                  <p className="form-list-subtitle">{isAdmin ? t("Every coordinator's forms, which you can change too.") : t("Only you and your organization's Admins see the forms you make.")}</p>
                </div>
              </div>
              <div className="data-table-wrap">
                <table className="data-table form-list-table">
                  <thead>
                    <tr><th scope="col">{t("Form")}</th><th scope="col">{t("Contents")}</th><th scope="col">{t("Made by")}</th><th scope="col">{t("Last changed")}</th><th scope="col"><span className="sr-only">{t("Actions")}</span></th></tr>
                  </thead>
                  <tbody>
                    {builtIn.map(row)}
                    {custom.map(row)}
                    {custom.length === 0 && (
                      <tr><td colSpan={5} className="data-table-empty"><FileText aria-hidden="true" /> {t("No forms of your own yet. Make a copy of the ISU form, or start a new one.")}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {removing && (
            <ConfirmSheet
              title={t("Remove {name}?", { name: localName(removing.name, language) })}
              description={t("It disappears from the list of forms. Forms already sent to researchers with it aren't affected.")}
              confirmLabel={t("Remove form")}
              destructive
              onConfirm={async () => {
                await formsApi.archive(org.id, removing.id)
                setRemoving(null)
                setNotice(t("{name} was removed.", { name: localName(removing.name, language) }))
                window.clearTimeout(noticeTimer.current)
                noticeTimer.current = window.setTimeout(() => setNotice(""), 5000)
                await load()
              }}
              onClose={() => setRemoving(null)}
            />
          )}
        </div>
      )}
    </WorkspaceLayout>
  )
}
