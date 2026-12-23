import { msg, useT } from "@/lib/i18n"
import { useEffect, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { BadgeCheck, Check, CircleCheck, ExternalLink, Link2, Save, TriangleAlert } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { CONNECT_ORCID_URL, disconnectOrcid, saveIdentifiers, type Identifiers, type MyProfile } from "@/lib/profile"
import { PROFILE_DEFS, type ProfileKey } from "@/Pages/CvBuilder/identifiers"
import { SERVER_IDENTIFIERS } from "./server-identifiers"
import "@/components/forms/forms.css"
import "../GeneralInformationPage.css"

/** What happened on the way back from ORCID (/profile?orcid=…) */
const ORCID_OUTCOMES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: msg("Your ORCID iD is connected: PEA now knows it really is yours.") },
  denied: { ok: false, text: msg("ORCID access wasn't granted, so nothing changed.") },
  expired: { ok: false, text: msg("The ORCID sign-in expired or didn't match this browser. Try connecting again.") },
  taken: { ok: false, text: msg("That ORCID iD is already connected to another PEA account. Contact your admin if it's yours.") },
  error: { ok: false, text: msg("The ORCID sign-in couldn't be completed. Try again later.") },
  not_configured: { ok: false, text: msg("ORCID isn't set up on this server yet.") },
}

/** The ORCID iD isn't typed: people connect it by signing in to ORCID */
const TYPED = SERVER_IDENTIFIERS.filter(({ server }) => server !== "orcid")
const ORCID = SERVER_IDENTIFIERS.find(({ server }) => server === "orcid")!

const draftOf = (identifiers: Identifiers) =>
  Object.fromEntries(SERVER_IDENTIFIERS.map(({ server }) => [server, identifiers[server] ?? ""])) as Record<keyof Identifiers, string>

/**
 * ORCID iD, ResearcherID and Scopus Author ID, saved on the profile. PEA uses them to find the person's publications
 * (evaluation form: "Missing from your form"; CV builder: import and metrics) and shows them on the CV.
 */
export function IdentifiersCard({ profile }: { profile: MyProfile }) {
  const t = useT()
  const saved = draftOf(profile.identifiers)
  const [draft, setDraft] = useState(saved)
  // Saved somewhere else (importing a CV): fields the person hasn't changed follow
  const [seen, setSeen] = useState(saved)
  if (SERVER_IDENTIFIERS.some(({ server }) => seen[server] !== saved[server])) {
    setSeen(saved)
    setDraft(Object.fromEntries(SERVER_IDENTIFIERS.map(({ server }) => [server, draft[server] === seen[server] ? saved[server] : draft[server]])) as Record<keyof Identifiers, string>)
  }
  const [touched, setTouched] = useState<Partial<Record<keyof Identifiers, boolean>>>({})
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const [orcidOutcome] = useState(() => ORCID_OUTCOMES[new URLSearchParams(location.search).get("orcid") ?? ""] ?? null)
  const [disconnecting, setDisconnecting] = useState(false)

  // Show the ORCID outcome once, then drop it from the address so a reload doesn't repeat it
  useEffect(() => {
    if (new URLSearchParams(location.search).has("orcid")) navigate({ pathname: location.pathname, hash: location.hash }, { replace: true })
  }, [location.search, location.pathname, location.hash, navigate])

  const disconnect = async () => {
    setDisconnecting(true)
    setError(null)
    try { await disconnectOrcid() } catch (cause) { setError(cause instanceof ApiError ? t(cause.message) : t("Couldn't remove your ORCID iD. Try again.")) } finally { setDisconnecting(false) }
  }

  const defOf = (key: ProfileKey) => PROFILE_DEFS.find(def => def.key === key)!
  const problems = Object.fromEntries(TYPED.map(({ key, server }) => [server, draft[server] ? defOf(key).validate(defOf(key).normalise(draft[server])) : null]))
  const dirty = TYPED.some(({ server }) => draft[server].trim() !== saved[server])
  const invalid = Object.values(problems).some(Boolean)

  const save = async () => {
    setTouched({ researcher_id: true, scopus_id: true })
    if (invalid) return
    setSaving(true)
    setError(null)
    try {
      const body = Object.fromEntries(TYPED.map(({ key, server }) => [server, draft[server] ? defOf(key).normalise(draft[server]) : ""]))
      const updated = await saveIdentifiers(body)
      setDraft(draftOf(updated.identifiers))
      setNotice(true)
    } catch (cause) {
      setError(cause instanceof ApiError ? t(cause.message) : t("Your identifiers weren't saved. Try again."))
    } finally {
      setSaving(false)
    }
  }

  const orcid = profile.identifiers.orcid
  const orcidDef = defOf(ORCID.key)
  const orcidField = (
    <div key="orcid" className="form-field">
      <span className="identifier-label">{t(orcidDef.label)}</span>
      {orcid && <p className="identifier-verified">
        <a href={orcidDef.toUrl(orcid)} target="_blank" rel="noopener noreferrer">{orcid}<ExternalLink aria-hidden="true" /></a>
        {profile.orcid_verified
          ? <span className="identifier-badge"><BadgeCheck aria-hidden="true" />{t("Verified with ORCID")}</span>
          : <span className="identifier-badge unverified"><TriangleAlert aria-hidden="true" />{t("Not verified")}</span>}
      </p>}
      <p className="field-hint">
        {!orcid ? `${t("Sign in to ORCID to add your iD.")} ${t(ORCID.use)}` : profile.orcid_verified ? `${t("Proven by signing in to ORCID.")} ${t(ORCID.use)}` : t("This iD was typed in. Connect it to show it's really yours.")}
        {orcid && <> <button type="button" className="text-action" disabled={disconnecting} onClick={() => void disconnect()}>{t("Remove")}</button></>}
      </p>
      {!profile.orcid_verified && <a className={buttonVariants({ variant: "outline", className: "dashboard-button identifier-connect" })} href={CONNECT_ORCID_URL}><Link2 aria-hidden="true" />{t("Connect ORCID iD")}</a>}
    </div>
  )

  return (
    <div id="identifiers" className="dashboard-card profile-card identifiers-card">
      <div className="card-heading">
        <div>
          <h3>{t("Profiles and identifiers")}</h3>
          <p className="card-subtitle">{t("Used to find your publications in Web of Science and shown on your CV.")}</p>
        </div>
        <div className="page-actions">
          <span className="save-status" role="status">{notice && !dirty && <><Check aria-hidden="true" />{t("Saved")}</>}</span>
          <Button className="dashboard-button" disabled={!dirty || saving} onClick={() => void save()}><Save />{saving ? t("Saving…") : t("Save")}</Button>
        </div>
      </div>
      {error && <p className="form-error-summary" role="alert">{error}</p>}
      {orcidOutcome && <p className={orcidOutcome.ok ? "identifiers-outcome" : "form-error-summary"} role="status">{orcidOutcome.ok && <BadgeCheck aria-hidden="true" />}{t(orcidOutcome.text)}</p>}
      <div className="identifiers-grid">
        {SERVER_IDENTIFIERS.map(({ key, server, use }) => {
          const def = defOf(key)
          const id = `identifier-${server}`
          const problem = touched[server] ? problems[server] : null
          const value = draft[server]
          const valid = value && !problems[server]
          if (server === "orcid") return orcidField
          return (
            <div key={server} className="form-field">
              <label htmlFor={id}>{t(def.label)}</label>
              <div className="cv-link-input">
                <input id={id} className="form-control" value={value} placeholder={def.placeholder} spellCheck={false}
                  inputMode={key === "scopus" ? "numeric" : undefined}
                  aria-invalid={problem ? true : undefined} aria-describedby={`${id}-hint`}
                  onChange={event => { setDraft(current => ({ ...current, [server]: event.target.value })); setNotice(false) }}
                  onBlur={() => {
                    if (value) setDraft(current => ({ ...current, [server]: def.normalise(value) }))
                    setTouched(current => ({ ...current, [server]: true }))
                  }} />
                {valid && <a className="cv-link-open" href={def.toUrl(def.normalise(value))} target="_blank" rel="noopener noreferrer" aria-label={t("Open {label} profile in a new tab", { label: def.label })}><CircleCheck aria-hidden="true" className="cv-link-ok" /><ExternalLink aria-hidden="true" /></a>}
              </div>
              <p id={`${id}-hint`} className={problem ? "field-error" : "field-hint"}>{problem ? t(problem) : `${t(def.hint)} ${t(use)}`}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
