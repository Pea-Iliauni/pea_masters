import { useEffect, useState } from "react"
import { Check, CircleAlert, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/forms/Switch"
import { EvaFace } from "@/components/eva/EvaFace"
import { ApiError } from "@/lib/api"
import { assistantSettingsApi, refreshAssistant, type AssistantRole, type AssistantSettings, type AssistantSettingsOut } from "@/lib/assistant"
import { useSession } from "@/lib/auth"
import { msg, useT } from "@/lib/i18n"
import { useLanguage } from "@/lib/language-context"
import { localName } from "@/lib/people"

const roles: { id: AssistantRole; label: string; hint: string }[] = [
  { id: "member", label: msg("Researchers"), hint: msg("Questions about their own profile, research outputs and evaluation") },
  { id: "coordinator", label: msg("Coordinators"), hint: msg("Also facts about the researchers they coordinate (never scores)") },
  { id: "admin", label: msg("Admins"), hint: msg("Also facts about everyone in the organization (never scores)") },
]

const models: { id: AssistantSettings["model"]; label: string }[] = [
  { id: "claude-sonnet-5-5", label: msg("Claude Sonnet 5.5 (recommended)") },
  { id: "claude-haiku-5-5", label: msg("Claude Haiku 5.5 (cheapest)") },
  { id: "claude-opus-5-5", label: msg("Claude Opus 5.5 (most capable, most expensive)") },
]

const same = (a: AssistantSettings, b: AssistantSettings) =>
  a.daily_limit === b.daily_limit && a.monthly_limit === b.monthly_limit && a.model === b.model
  && a.roles.length === b.roles.length && a.roles.every(role => b.roles.includes(role))

/** Settings > EVA assistant, for Admins: who may use EVA, the limits and the model, per organization */
export function AssistantSection() {
  const t = useT()
  const { language } = useLanguage()
  const session = useSession()
  const orgs = session?.organizations.filter(org => session.isRoot || org.roles.includes("admin")) ?? []
  const [orgId, setOrgId] = useState(orgs[0]?.id ?? "")
  const [saved, setSaved] = useState<AssistantSettingsOut | null>(null)
  const [draft, setDraft] = useState<AssistantSettings | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(false)

  useEffect(() => {
    if (!orgId) return
    let cancelled = false
    assistantSettingsApi.get(orgId)
      .then(found => { if (!cancelled) { setSaved(found); setDraft(found); setFailed(null) } })
      .catch((error: unknown) => { if (!cancelled) setFailed(error instanceof ApiError ? error.message : msg("Something went wrong. Please try again.")) })
    return () => { cancelled = true }
  }, [orgId])

  if (!orgId) return null
  const dirty = saved && draft ? !same(saved, draft) : false
  const valid = draft ? draft.daily_limit >= 1 && draft.daily_limit <= 500 && draft.monthly_limit >= 1 : false

  const change = (next: Partial<AssistantSettings>) => { setDraft(current => current && { ...current, ...next }); setNotice(false) }
  const save = async () => {
    if (!draft) return
    setSaving(true)
    try {
      const result = await assistantSettingsApi.save(orgId, draft)
      setSaved(result)
      setDraft(result)
      setNotice(true)
      setFailed(null)
      void refreshAssistant(session?.id ?? null)
    } catch (error) {
      setFailed(error instanceof ApiError ? error.message : msg("Something went wrong. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="dashboard-card settings-card" aria-labelledby="assistant-heading">
      <div className="card-heading">
        <h2 id="assistant-heading">{t("EVA assistant")}</h2>
        <EvaFace variant="classic" mood={draft?.roles.length ? "welcoming" : "sleeping"} size={40} />
      </div>
      <p className="dashboard-muted">{t("EVA answers questions about people's own PEA data in a chat window. It can only read, chats aren't saved, and file contents are never sent. Questions go to Anthropic's Claude.")}</p>

      {orgs.length > 1 && (
        <div className="eva-settings-numbers">
          <label><span>{t("Organization")}</span>
            <select value={orgId} onChange={event => setOrgId(event.target.value)}>
              {orgs.map(org => <option key={org.id} value={org.id}>{localName(org.name, language)}</option>)}
            </select>
          </label>
        </div>
      )}

      {failed && <p className="form-error-summary" role="alert">{t(failed)}</p>}
      {saved && draft && <>
        <p className={`eva-connection ${saved.connected ? "ok" : "off"}`}>
          {saved.connected ? <Check size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
          {saved.connected ? t("Connected to the AI service.") : t("Not connected yet: the server has no API key. EVA stays hidden until it has one.")}
        </p>

        <div className="eva-settings-roles" role="group" aria-label={t("Who can use EVA")}>
          {roles.map(role => (
            <div className="setting-row" key={role.id}>
              <div className="setting-text"><p id={`eva-role-${role.id}`}>{t(role.label)}</p><small id={`eva-role-${role.id}-hint`}>{t(role.hint)}</small></div>
              <div className="setting-control">
                <Switch checked={draft.roles.includes(role.id)} labelledBy={`eva-role-${role.id}`} describedBy={`eva-role-${role.id}-hint`}
                  onChange={on => change({ roles: on ? [...draft.roles, role.id] : draft.roles.filter(r => r !== role.id) })} />
              </div>
            </div>
          ))}
        </div>

        <div className="eva-settings-numbers">
          <label><span>{t("Questions per person per day")}</span>
            <input type="number" min={1} max={500} value={draft.daily_limit} onChange={event => change({ daily_limit: Number(event.target.value) })} />
          </label>
          <label><span>{t("Questions per month, whole organization")}</span>
            <input type="number" min={1} value={draft.monthly_limit} onChange={event => change({ monthly_limit: Number(event.target.value) })} />
            <small>{t("Used this month: {n}", { n: saved.used_this_month })}</small>
          </label>
          <label><span>{t("AI model")}</span>
            <select value={draft.model} onChange={event => change({ model: event.target.value as AssistantSettings["model"] })}>
              {models.map(model => <option key={model.id} value={model.id}>{t(model.label)}</option>)}
            </select>
          </label>
        </div>

        <div className="page-actions settings-actions">
          <span className="save-status" role="status">{notice && !dirty && <><Check aria-hidden="true" />{t("Changes saved")}</>}</span>
          <Button variant="outline" className="dashboard-button" disabled={!dirty || saving} onClick={() => setDraft(saved)}>{t("Cancel")}</Button>
          <Button className="dashboard-button" disabled={!dirty || !valid || saving} onClick={() => void save()}><Save />{saving ? t("Saving…") : t("Save changes")}</Button>
        </div>
      </>}
    </section>
  )
}
