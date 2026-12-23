import { shortDateTime } from "@/lib/i18n/dates"
import { msg, useT } from "@/lib/i18n"
import { useEffect, useMemo, useRef, useState } from "react"
import { Check, Info, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { useLanguage, type Language } from "@/lib/language-context"
import { BIOGRAPHY_MAX_LENGTH, saveBiography, type MyProfile } from "@/lib/profile"
import { htmlTextLength } from "../html-text"
import { RichTextEditor } from "../RichTextEditor"
import { IdentifiersCard } from "./IdentifiersCard"
import "../GeneralInformationPage.css"

const languageCopy = {
  EN: { name: msg("English"), htmlLang: "en" },
  KA: { name: msg("Georgian"), htmlLang: "ka" },
} as const

/** What this section edits: the biography in each interface language. (The photo is changed in the header above.) */
type Draft = { biography: Record<Language, string> }

function draftOf(profile: MyProfile): Draft {
  return { biography: { EN: profile.biography.en ?? "", KA: profile.biography.ka ?? "" } }
}

/** General information: biography (English and Georgian) and research identifiers, saved on the server. */
export function AboutSection({ profile }: { profile: MyProfile }) {
  const t = useT()
  const { language } = useLanguage()
  const copy = languageCopy[language]
  const saved = useMemo(() => draftOf(profile), [profile])
  const [draft, setDraft] = useState<Draft>(saved)
  const [editorVersion, setEditorVersion] = useState(0)
  const [saving, setSaving] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const characterCount = useMemo(() => htmlTextLength(draft.biography[language]), [draft.biography, language])
  const overLimit = characterCount > BIOGRAPHY_MAX_LENGTH
  // Saved from elsewhere (the faculty page import): show it in each language the person hasn't changed here
  const shown = useRef(saved)
  useEffect(() => {
    const before = shown.current
    shown.current = saved
    const langs = (["EN", "KA"] as const).filter(lang => before.biography[lang] !== saved.biography[lang])
    if (langs.length === 0) return
    setDraft(current => {
      const untouched = langs.filter(lang => current.biography[lang] === before.biography[lang])
      if (untouched.length === 0) return current
      const biography = { ...current.biography }
      for (const lang of untouched) biography[lang] = saved.biography[lang]
      return { biography }
    })
    setEditorVersion(version => version + 1)
  }, [saved])

  const biographyChanged = (["EN", "KA"] as const).some(lang => draft.biography[lang] !== saved.biography[lang])
  const dirty = biographyChanged

  // Warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const cancel = () => {
    setDraft(saved)
    setEditorVersion(version => version + 1) // reload the editor with the saved content
    setSavedNotice(false)
    setSaveError(null)
  }

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const latest = await saveBiography({ en: draft.biography.EN, ka: draft.biography.KA })
      // The server cleans the HTML, so show exactly what it kept
      setDraft(draftOf(latest))
      setEditorVersion(version => version + 1)
      setSavedNotice(true)
    } catch (cause) {
      setSaveError(cause instanceof ApiError ? t(cause.message) : t("Something went wrong. Your changes weren't saved."))
    } finally {
      setSaving(false)
    }
  }

  const lastSaved = profile.updated_at && shortDateTime(new Date(profile.updated_at), language)

  return (
    <section id="general" className="profile-section" aria-labelledby="general-heading">
      <div className="section-heading">
        <div>
          <h2 id="general-heading">{t("General information")}</h2>
          <p>{t("Your biography appears on your profile and CV.")}</p>
        </div>
        <div className="page-actions">
          <span className="save-status" role="status">{savedNotice && !dirty && <><Check aria-hidden="true" />{t("Changes saved")}</>}</span>
          {dirty && <Button variant="outline" className="dashboard-button" disabled={saving} onClick={cancel}>{t("Cancel")}</Button>}
          <Button className="dashboard-button" disabled={!dirty || saving || overLimit} onClick={() => void save()}><Save />{saving ? t("Saving…") : t("Save changes")}</Button>
        </div>
      </div>

      {saveError && <div className="form-error-summary" role="alert">{saveError}</div>}

      <div className="dashboard-card profile-card">
        <div className="card-heading"><h3>{t("Biography")}</h3></div>
        <div className="info-banner">
          <Info aria-hidden="true" />
          <div>
            <p>{t(language === "EN" ? "You are writing the English text" : "You are writing the Georgian text")}</p>
            <small>
              {t("It is saved for the language you selected in the top bar ({language}). Change the language there to write the other text.", { language })}
            </small>
          </div>
        </div>
        <RichTextEditor
          key={`${language}-${editorVersion}`}
          initialHtml={draft.biography[language]}
          onChange={html => { setDraft(current => ({ ...current, biography: { ...current.biography, [language]: html } })); setSavedNotice(false) }}
          maxLength={BIOGRAPHY_MAX_LENGTH}
          label={t("Biography ({language})", { language: t(copy.name) })}
          placeholder={t(language === "EN" ? "Write a short biography in English…" : "Write a short biography in Georgian…")}
          lang={copy.htmlLang}
        />
        <div className="editor-footer">
          <span>{dirty ? t("Unsaved changes") : lastSaved ? t("Saved · {date}", { date: lastSaved }) : t("Not saved yet")}</span>
          <span className={overLimit ? "over-limit" : undefined}>{t("{n} / {max} characters", { n: characterCount, max: BIOGRAPHY_MAX_LENGTH })}</span>
        </div>
      </div>

      <IdentifiersCard profile={profile} />
    </section>
  )
}
