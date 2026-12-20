import { msg, useT } from "@/lib/i18n"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Navigate, useNavigate, useParams } from "react-router"
import { Bell, Check, Database, Download, Globe, Info, Lock, LogOut, Palette, Save, ShieldCheck, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceLayout } from "@/components/layout/WorkspaceLayout"
import { Switch } from "@/components/forms/Switch"
import "@/components/forms/forms.css"
import { useLanguage } from "@/lib/language-context"
import { signOut, useSession } from "@/lib/auth"
import { saveVisibility, useIdentity, useMyProfile, useProfile } from "@/lib/profile"
import { ApiError } from "@/lib/api"
import { applyDisplaySettings, loadPalettes, loadSettings, savePalettes, saveSettings, type Settings } from "@/lib/settings"
import { applyPalette, customThemeId, themes, type Theme } from "@/lib/themes"
import type { CustomPalette, PaletteInput } from "@/lib/palette"
import { PalettesSection } from "./PalettesSection"
import { timeZones } from "./settingsMock"
import "./SettingsPage.css"

const sections = [
  { id: "account", label: msg("Account"), icon: UserRound },
  { id: "security", label: msg("Sign-in & security"), icon: ShieldCheck },
  { id: "notifications", label: msg("Notifications"), icon: Bell },
  { id: "language", label: msg("Language & accessibility"), icon: Globe },
  { id: "customization", label: msg("Customization"), icon: Palette },
  { id: "privacy", label: msg("Privacy"), icon: Lock },
  { id: "data", label: msg("Your data"), icon: Database },
] as const

type SectionId = (typeof sections)[number]["id"]

/** Sections whose fields are saved with the "Save changes" button in the page heading */
const preferenceSections: SectionId[] = ["language", "customization", "privacy"]

const notificationEvents: { label: string; hint: string }[] = [
  { label: msg("An evaluation form is sent to you"), hint: msg("Or changed before you start filling it in") },
  { label: msg("Your coordinator decides"), hint: msg("An entry is rejected, or your form is returned or approved") },
  { label: msg("Your deadline is near"), hint: msg("A week before it, if your form isn't submitted yet") },
  { label: msg("An Admin makes an exception"), hint: msg("Your deadline is extended, or an approval is reopened") },
  { label: msg("Coordinators: a form is submitted"), hint: msg("When one of your researchers submits or resubmits") },
]

const dateFormats: Settings["dateFormat"][] = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]

function formatDate(date: Date, format: Settings["dateFormat"]) {
  const dd = String(date.getDate()).padStart(2, "0")
  const mm = String(date.getMonth() + 1).padStart(2, "0")
  const yyyy = String(date.getFullYear())
  return format.replace("DD", dd).replace("MM", mm).replace("YYYY", yyyy)
}

function sameSettings(a: Settings, b: Settings) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** One labelled row with a control on the right (switch, select, ...) */
function SettingRow({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-text">
        <p id={`${id}-label`}>{label}</p>
        {hint && <small id={`${id}-hint`}>{hint}</small>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  )
}

function InfoBanner({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="info-banner">
      <Info aria-hidden="true" />
      <div><p>{title}</p><small>{children}</small></div>
    </div>
  )
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  const t = useT()
  return (
    <div className="settings-readonly-field">
      <dt>{label}<Lock aria-label={t("Locked")} /></dt>
      <dd>{value}</dd>
    </div>
  )
}

/** /settings/:sectionId */
export function SettingsPage() {
  const t = useT()
  const { sectionId } = useParams()
  const navigate = useNavigate()
  const { language, setLanguage } = useLanguage()

  const [saved, setSaved] = useState<Settings>(() => ({ ...loadSettings(), language }))
  const [draft, setDraft] = useState<Settings>(saved)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  // The top-bar language switch changes the language directly; keep this page in step
  const [seenLanguage, setSeenLanguage] = useState(language)
  if (seenLanguage !== language) {
    setSeenLanguage(language)
    setSaved(current => ({ ...current, language }))
    setDraft(current => ({ ...current, language }))
  }

  const dirty = !sameSettings(draft, saved)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  // This browser's own palettes, and the one being edited (shown across the app while the editor is open)
  const [palettes, setPalettes] = useState<CustomPalette[]>(loadPalettes)
  const [editedPalette, setEditedPalette] = useState<PaletteInput | null>(null)
  const [storageFailed, setStorageFailed] = useState(false)

  // Preview the chosen colour theme across the app while it is still a draft...
  useEffect(() => {
    if (editedPalette) applyPalette(editedPalette)
    else applyDisplaySettings({ ...saved, theme: draft.theme }, palettes)
  }, [draft.theme, saved, palettes, editedPalette])
  // ...and fall back to the saved one when leaving Settings without saving
  useEffect(() => () => applyDisplaySettings(loadSettings()), [])

  // Warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  // /settings with no section shows Account directly (redirecting would flash an empty frame)
  const section = sectionId === undefined ? sections[0] : sections.find(item => item.id === sectionId)
  if (!section) return <Navigate to="/settings/account" replace />

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setDraft(current => ({ ...current, [key]: value }))
    setNotice(false)
  }

  const cancel = () => { setDraft(saved); setNotice(false) }

  /** Keeps the theme choice right away (the other unsaved changes stay drafts) */
  const keepTheme = (theme: Settings["theme"]) => {
    setSaved(current => ({ ...current, theme }))
    setDraft(current => ({ ...current, theme }))
    saveSettings({ ...loadSettings(), theme })
  }

  const savePalette = (palette: CustomPalette) => {
    const next = palettes.some(item => item.id === palette.id)
      ? palettes.map(item => (item.id === palette.id ? palette : item))
      : [...palettes, palette]
    setPalettes(next)
    setStorageFailed(!savePalettes(next))
    setEditedPalette(null)
    keepTheme(customThemeId(palette) as Settings["theme"])
  }

  const deletePalette = (palette: CustomPalette) => {
    const next = palettes.filter(item => item.id !== palette.id)
    setPalettes(next)
    setStorageFailed(!savePalettes(next))
    const id = customThemeId(palette)
    if (saved.theme === id) keepTheme("light")
    else if (draft.theme === id) setDraft(current => ({ ...current, theme: saved.theme }))
  }

  const save = () => {
    setSaving(true)
    // TODO: replace with the API call once the back end exists
    timer.current = window.setTimeout(() => {
      saveSettings(draft)
      applyDisplaySettings(draft)
      if (draft.language !== language) {
        setSeenLanguage(draft.language)
        setLanguage(draft.language)
      }
      setSaved(draft)
      setSaving(false)
      setNotice(true)
      timer.current = window.setTimeout(() => setNotice(false), 4000)
    }, 500)
  }

  const showSaveActions = preferenceSections.includes(section.id)

  return (
    <WorkspaceLayout breadcrumb={[{ label: t("Settings"), to: "/settings/account" }, { label: t(section.label) }]}>
      {() => (
        <div className="dashboard-content">
          <div className="page-heading">
            <div>
              <h1>{t("Settings")}</h1>
              <p>{t("Manage your account, security and preferences.")}</p>
            </div>
            {showSaveActions && (
              <div className="page-actions settings-actions">
                <span className="save-status" role="status">{notice && !dirty && <><Check aria-hidden="true" />{t("Changes saved")}</>}</span>
                <Button variant="outline" className="dashboard-button" disabled={!dirty || saving} onClick={cancel}>{t("Cancel")}</Button>
                <Button className="dashboard-button" disabled={!dirty || saving} onClick={save}><Save />{saving ? t("Saving…") : t("Save changes")}</Button>
              </div>
            )}
          </div>

          <div className="settings-layout">
            <nav className="dashboard-card settings-nav" aria-label={t("Settings sections")}>
              <ul>
                {sections.map(item => {
                  const Icon = item.icon
                  return (
                    <li key={item.id}>
                      <button aria-current={item.id === section.id ? "page" : undefined} onClick={() => navigate(`/settings/${item.id}`)}>
                        <Icon aria-hidden="true" />
                        <span>{t(item.label)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </nav>

            <div className="settings-panels">
              {section.id === "account" && <AccountSection onEditProfile={() => navigate("/profile/general")} />}
              {section.id === "security" && <SecuritySection />}
              {section.id === "notifications" && (
                <NotificationsSection />
              )}
              {section.id === "language" && <LanguageSection settings={draft} onChange={update} />}
              {section.id === "customization" && (
                <>
                  <CustomizationSection theme={draft.theme} onChange={theme => update("theme", theme)} />
                  <PalettesSection theme={draft.theme} palettes={palettes} storageFailed={storageFailed}
                    onChoose={theme => update("theme", theme as Settings["theme"])} onSave={savePalette}
                    onDelete={deletePalette} onPreview={setEditedPalette} />
                </>
              )}
              {section.id === "privacy" && <PrivacySection settings={draft} onChange={update} />}
              {section.id === "data" && <DataSection settings={saved} onSignOut={() => { void signOut(); navigate("/login", { replace: true }) }} />}
            </div>
          </div>
        </div>
      )}
    </WorkspaceLayout>
  )
}

/* ---------- Account ---------- */

function AccountSection({ onEditProfile }: { onEditProfile: () => void }) {
  const t = useT()
  const { photo } = useProfile()
  const account = useIdentity()
  return (
    <>
      <section className="dashboard-card settings-card" aria-labelledby="account-heading">
        <div className="card-heading">
          <h2 id="account-heading">{t("Account")}</h2>
          <Button variant="outline" className="dashboard-button settings-small-button" onClick={onEditProfile}>{t("Edit public profile")}</Button>
        </div>
        <div className="settings-account">
          <div className="settings-account-avatar" aria-hidden="true">{photo ? <img src={photo} alt="" /> : account.initials}</div>
          <div>
            <p className="settings-account-name">{account.fullName}</p>
            <small>{[account.position, account.department, account.faculty].filter(Boolean).join(" · ") || account.email}</small>
          </div>
        </div>
        <dl className="settings-readonly-grid">
          <ReadOnlyField label={t("Full name")} value={account.fullName} />
          <ReadOnlyField label={t("University email")} value={account.email} />
          <ReadOnlyField label={t("Faculty / School")} value={account.faculty || t("Not set")} />
          <ReadOnlyField label={t("Department")} value={account.department || t("Not set")} />
          <ReadOnlyField label={t("Academic position")} value={account.position || t("Not set")} />
        </dl>
        <InfoBanner title={t("Managed by your organization")}>
          {t("Your name and email come from your university Google account. Your faculty, department and position are set by your organization's PEA Admin; contact them to change these.")}
        </InfoBanner>
      </section>
    </>
  )
}

/* ---------- Sign-in & security ---------- */

/** PEA has no passwords: people sign in with their university Google account, whose security Google manages. */
function SecuritySection() {
  const t = useT()
  const session = useSession()
  return (
    <section className="dashboard-card settings-card" aria-labelledby="signin-heading">
      <div className="card-heading"><h2 id="signin-heading">{t("How you sign in")}</h2></div>
      <dl className="settings-readonly-grid">
        <ReadOnlyField label={t("Sign-in method")} value={t("Google (university account)")} />
        <ReadOnlyField label={t("Account")} value={session?.email ?? ""} />
      </dl>
      <InfoBanner title={t("No PEA password")}>
        {t("You sign in with your university Google account, so there's no separate password to change here. Your password, two-step verification and signed-in devices are managed in your Google account.")}
      </InfoBanner>
      <div className="settings-form-actions">
        <a className="dashboard-button settings-link-button" href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">
          <ShieldCheck aria-hidden="true" />{t("Open Google account security")}
        </a>
      </div>
    </section>
  )
}

/* ---------- Notifications ---------- */

/** What PEA notifies people about. Only in the app for now: there's nothing to switch on or off yet. */
function NotificationsSection() {
  const t = useT()
  return (
    <section className="dashboard-card settings-card" aria-labelledby="notify-heading">
      <div className="card-heading"><h2 id="notify-heading">{t("Notifications")}</h2></div>
      <p className="settings-notify-intro">{t("PEA tells you under the bell in the top bar when:")}</p>
      <ul className="settings-notify-list">
        {notificationEvents.map(event => <li key={event.label}><p className="settings-event-label">{t(event.label)}</p><small className="settings-event-hint">{t(event.hint)}</small></li>)}
      </ul>
      <InfoBanner title={t("Email comes later")}>
        {t("For now notifications are only shown in PEA itself. Once PEA can send email, you'll be able to choose here which of them also reach your inbox.")}
      </InfoBanner>
    </section>
  )
}

/* ---------- Language & accessibility ---------- */

function LanguageSection({ settings, onChange }: { settings: Settings; onChange: <K extends keyof Settings>(key: K, value: Settings[K]) => void }) {
  const t = useT()
  const today = new Date()
  return (
    <>
      <section className="dashboard-card settings-card" aria-labelledby="language-heading">
        <div className="card-heading"><h2 id="language-heading">{t("Language & region")}</h2></div>
        <SettingRow id="language" label={t("Interface language")} hint={t("Also the language you enter profile content in. You can switch it in the top bar too.")}>
          <select className="form-control settings-select" aria-labelledby="language-label" aria-describedby="language-hint" value={settings.language} onChange={e => onChange("language", e.target.value as Settings["language"])}>
            <option value="EN">English</option>
            <option value="KA" lang="ka">ქართული (Georgian)</option>
          </select>
        </SettingRow>
        <SettingRow id="date-format" label={t("Date format")} hint={t("Today would be shown as {date}.", { date: formatDate(today, settings.dateFormat) })}>
          <select className="form-control settings-select" aria-labelledby="date-format-label" aria-describedby="date-format-hint" value={settings.dateFormat} onChange={e => onChange("dateFormat", e.target.value as Settings["dateFormat"])}>
            {dateFormats.map(format => <option key={format} value={format}>{format}</option>)}
          </select>
        </SettingRow>
        <SettingRow id="time-zone" label={t("Time zone")} hint={t("Used for deadlines and reminders.")}>
          <select className="form-control settings-select" aria-labelledby="time-zone-label" aria-describedby="time-zone-hint" value={settings.timeZone} onChange={e => onChange("timeZone", e.target.value)}>
            {timeZones.map(zone => <option key={zone} value={zone}>{zone.replace("_", " ")}</option>)}
          </select>
        </SettingRow>
      </section>

      <section className="dashboard-card settings-card" aria-labelledby="accessibility-heading">
        <div className="card-heading"><h2 id="accessibility-heading">{t("Accessibility")}</h2></div>
        <SettingRow id="reduce-motion" label={t("Reduce motion")} hint={t("Turn off animations and sliding panels.")}>
          <Switch checked={settings.reduceMotion} onChange={value => onChange("reduceMotion", value)} labelledBy="reduce-motion-label" describedBy="reduce-motion-hint" />
        </SettingRow>
      </section>
    </>
  )
}

/* ---------- Customization ---------- */

function CustomizationSection({ theme, onChange }: { theme: Settings["theme"]; onChange: (theme: Settings["theme"]) => void }) {
  const t = useT()
  const option = (item: Theme) => <ThemeOption key={item.id} theme={item} selected={item.id === theme} onChange={onChange} />
  return (
    <section className="dashboard-card settings-card" aria-labelledby="theme-heading">
      <div className="card-heading"><h2 id="theme-heading">{t("Colour theme")}</h2></div>
      <p className="settings-card-intro" id="theme-hint">{t("Pick a theme to preview it across the app, then save changes to keep it.")}</p>
      {/* One radio group: the university themes are a second set of the same choice */}
      <div role="radiogroup" aria-labelledby="theme-heading" aria-describedby="theme-hint">
        <div className="theme-grid">{themes.filter(item => !item.group).map(option)}</div>
        <h3 className="theme-group-heading" id="university-themes-heading">{t("University colours")}</h3>
        <div className="theme-grid" role="group" aria-labelledby="university-themes-heading">
          {themes.filter(item => item.group === "university").map(option)}
        </div>
      </div>
    </section>
  )
}

function ThemeOption({ theme, selected, onChange }: { theme: Theme; selected: boolean; onChange: (theme: Settings["theme"]) => void }) {
  const t = useT()
  return (
    <label className="theme-option">
      <input type="radio" name="theme" value={theme.id} checked={selected} onChange={() => onChange(theme.id)} className="sr-only" />
      <span className="theme-swatches" aria-hidden="true">
        {theme.swatches.map(swatch => <span key={swatch.name} style={{ background: swatch.hex }} title={`${t(swatch.name)} ${swatch.hex}`} />)}
      </span>
      <span className="theme-option-body">
        <span className="theme-option-title">
          <span>{t(theme.name)}</span>
          <span className="theme-mode">{theme.mode === "dark" ? t("Dark") : t("Light")}</span>
          {selected && <Check className="theme-selected" aria-hidden="true" />}
        </span>
        <small>{t(theme.description)}</small>
      </span>
    </label>
  )
}

/* ---------- Privacy ---------- */

const visibilityOptions: { value: "public" | "private"; label: string; hint: string }[] = [
  { value: "public", label: msg("Everyone at the university"), hint: msg("Anyone signed in to PEA can open your profile from the People page.") },
  { value: "private", label: msg("Private"), hint: msg("Only you, your organization's Admins and your Coordinator, who review you. Others see your name and department, and that your profile is private.") },
]

/** Saved on the server right away (app/profiles.py, PUT /me/profile/visibility) */
function ProfileVisibility() {
  const t = useT()
  const { profile } = useMyProfile()
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  // The choice shows at once; if saving fails it goes back
  const [pending, setPending] = useState<"public" | "private" | null>(null)
  const current = pending ?? (profile ? (profile.is_public ? "public" : "private") : null)

  async function choose(value: "public" | "private") {
    if (saving || value === current) return
    setSaving(true)
    setPending(value)
    setMessage(null)
    try {
      await saveVisibility({ is_public: value === "public" })
      setMessage({ ok: true, text: value === "public" ? t("Your profile is visible to everyone at the university.") : t("Your profile is private.") })
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof ApiError ? t(cause.message) : t("Couldn't save. Please try again.") })
    } finally {
      setSaving(false)
      setPending(null)
    }
  }

  return (
    <section className="dashboard-card settings-card" aria-labelledby="visibility-heading" aria-busy={saving}>
      <div className="card-heading"><h2 id="visibility-heading">{t("Who can see your profile")}</h2></div>
      <div className="settings-radio-group" role="radiogroup" aria-labelledby="visibility-heading">
        {visibilityOptions.map(option => (
          <label key={option.value} className="settings-radio">
            <input type="radio" name="profile-visibility" value={option.value} checked={current === option.value}
              disabled={current === null || saving} onChange={() => void choose(option.value)} />
            <span>
              <span className="settings-radio-label">{t(option.label)}</span>
              <small>{t(option.hint)}</small>
            </span>
          </label>
        ))}
      </div>
      {message && <p className={message.ok ? "settings-saved" : "field-error"} role="status">{message.ok && <Check aria-hidden="true" />}{message.text}</p>}
    </section>
  )
}

/** "Show my email" and "Show my photo": saved on the server right away, like the visibility choice */
function ProfileShows({ hidden }: { hidden: boolean }) {
  const t = useT()
  const { profile } = useMyProfile()
  // A switch shows its new position at once; if saving fails it goes back
  const [pending, setPending] = useState<{ show_email?: boolean; show_photo?: boolean }>({})
  const [failure, setFailure] = useState("")

  async function toggle(key: "show_email" | "show_photo", value: boolean) {
    setPending(current => ({ ...current, [key]: value }))
    setFailure("")
    try {
      await saveVisibility({ [key]: value })
    } catch (cause) {
      setFailure(cause instanceof ApiError ? t(cause.message) : t("Couldn't save. Please try again."))
    } finally {
      setPending(current => {
        const next = { ...current }
        delete next[key]
        return next
      })
    }
  }

  const value = (key: "show_email" | "show_photo") => pending[key] ?? profile?.[key] ?? true
  const off = !profile || hidden
  return (
    <>
      <SettingRow id="show-email" label={t("Show my email address")} hint={t("On the People page and your profile. Your Admins and Coordinator always see it.")}>
        <Switch checked={value("show_email")} onChange={next => void toggle("show_email", next)} labelledBy="show-email-label" describedBy="show-email-hint" disabled={off} />
      </SettingRow>
      <SettingRow id="show-photo" label={t("Show my photo")} hint={t("Otherwise colleagues see your initials. Your Admins and Coordinator always see it.")}>
        <Switch checked={value("show_photo")} onChange={next => void toggle("show_photo", next)} labelledBy="show-photo-label" describedBy="show-photo-hint" disabled={off} />
      </SettingRow>
      {failure && <p className="field-error" role="alert">{failure}</p>}
    </>
  )
}

function PrivacySection({ settings, onChange }: { settings: Settings; onChange: <K extends keyof Settings>(key: K, value: Settings[K]) => void }) {
  const t = useT()
  const { profile } = useMyProfile()
  const hidden = profile ? !profile.is_public : false
  return (
    <>
      <ProfileVisibility />

      <section className="dashboard-card settings-card" aria-labelledby="shown-heading">
        <div className="card-heading"><h2 id="shown-heading">{t("What your profile shows")}</h2></div>
        <ProfileShows hidden={hidden} />
        <SettingRow id="indexing" label={t("Let search engines find my profile")} hint={t("Your profile can appear in Google and other search results.")}>
          <Switch checked={settings.searchIndexing && !hidden} onChange={value => onChange("searchIndexing", value)} labelledBy="indexing-label" describedBy="indexing-hint" disabled={hidden} />
        </SettingRow>
        {hidden && (
          <InfoBanner title={t("Your profile is private")}>
            {t("These options apply again when you make your profile visible.")}
          </InfoBanner>
        )}
      </section>
    </>
  )
}

/* ---------- Your data ---------- */

function DataSection({ settings, onSignOut }: { settings: Settings; onSignOut: () => void }) {
  const t = useT()
  const account = useIdentity()
  const download = () => {
    const data = { exportedAt: new Date().toISOString(), account, settings }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
    const link = document.createElement("a")
    link.href = url
    link.download = "pea-my-data.json"
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <section className="dashboard-card settings-card" aria-labelledby="export-heading">
        <div className="card-heading"><h2 id="export-heading">{t("Download your data")}</h2></div>
        <SettingRow id="export" label={t("Export a copy")} hint={t("Your account details and settings as a JSON file.")}>
          <Button variant="outline" className="dashboard-button" onClick={download}><Download />{t("Download")}</Button>
        </SettingRow>
      </section>

      <section className="dashboard-card settings-card" aria-labelledby="session-heading">
        <div className="card-heading"><h2 id="session-heading">{t("Sign out")}</h2></div>
        <SettingRow id="sign-out" label={t("Sign out on this device")} hint={t("You'll sign in again with your university Google account.")}>
          <Button variant="outline" className="dashboard-button" onClick={onSignOut}><LogOut />{t("Sign out")}</Button>
        </SettingRow>
      </section>

      <section className="dashboard-card settings-card" aria-labelledby="close-heading">
        <div className="card-heading"><h2 id="close-heading">{t("Close account")}</h2></div>
        <InfoBanner title={t("Accounts are managed by Ilia State University")}>
          {t("Your account is closed automatically when you leave the university. To close it sooner, contact your faculty admin.")}
        </InfoBanner>
      </section>
    </>
  )
}
