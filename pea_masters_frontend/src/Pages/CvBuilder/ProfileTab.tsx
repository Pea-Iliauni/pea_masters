import { useT } from "@/lib/i18n"
import { useState } from "react"
import { Link } from "react-router"
import { CircleCheck, ExternalLink, LoaderCircle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { KeywordInput } from "@/components/forms/KeywordInput"
import { Switch } from "@/components/forms/Switch"
import { useStore } from "@/lib/store"
import { savedResearch } from "@/Pages/Profile/profile-data"
import { ApiError } from "@/lib/api"
import { useMyProfile } from "@/lib/profile"
import { fetchMyDocuments } from "@/lib/wos"
import { SERVER_IDENTIFIERS } from "@/Pages/Profile/sections/server-identifiers"
import type { CvData } from "./cv-model"
import { Field } from "./cv-ui"
import { describedBy, type ChangeCv } from "./form-utils"
import { PROFILE_DEFS, type ProfileKey } from "./identifiers"

const SUMMARY_MAX = 1200
const METRIC_SOURCES = ["Scopus", "Web of Science", "Google Scholar"]

/** "Profile & links" tab: headline, research statement, interests, research profile IDs and metrics. */
export function ProfileTab({ cv, change }: { cv: CvData; change: ChangeCv }) {
  const t = useT()
  // Profile IDs are checked once the researcher leaves the field, not on every keystroke
  const [touched, setTouched] = useState<Partial<Record<ProfileKey, boolean>>>({})

  const setPersonal = (key: keyof CvData["personal"], value: string) => change(current => ({ ...current, personal: { ...current.personal, [key]: value } }))
  const setMetric = (key: keyof CvData["metrics"], value: string) => change(current => ({ ...current, metrics: { ...current.metrics, [key]: value } }))
  const setProfile = (key: ProfileKey, value: string) => change(current => ({ ...current, profiles: { ...current.profiles, [key]: value } }))

  const summaryLength = cv.personal.summary.length
  const { profile } = useMyProfile()
  const profileInterests = useStore(savedResearch).interests
  const [metricsState, setMetricsState] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null })

  const fillMetrics = async () => {
    setMetricsState({ busy: true, message: null })
    try {
      const { metrics, checked_at } = await fetchMyDocuments()
      change(current => ({ ...current, metrics: { hIndex: String(metrics.h_index), citations: String(metrics.times_cited), source: "Web of Science", asOf: checked_at.slice(0, 7) } }))
      setMetricsState({ busy: false, message: t(metrics.documents === 1 ? "Filled from {n} Web of Science document. The h-index is calculated by PEA from its citation count." : "Filled from {n} Web of Science documents. The h-index is calculated by PEA from their citation counts.", { n: metrics.documents }) })
    } catch (cause) {
      setMetricsState({ busy: false, message: cause instanceof ApiError ? t(cause.message) : t("Web of Science couldn't be reached. Try again later.") })
    }
  }

  return (
    <div className="cv-tab-panel">
      <section className="dashboard-card cv-card" aria-labelledby="cv-about-heading">
        <div className="card-heading"><h2 id="cv-about-heading">{t("About you")}</h2></div>
        <div className="form-grid">
          <Field id="cv-headline" label={t("Headline")} span={2} hint={t("Shown under your name. Defaults to your academic position.")}>
            <input id="cv-headline" className="form-control" value={cv.personal.headline} maxLength={120} aria-describedby="cv-headline-hint" onChange={e => setPersonal("headline", e.target.value)} />
          </Field>
          <Field id="cv-phone" label={t("Phone (optional)")} span={2} hint={t("Hidden from visitors unless you allow it under Visibility.")}>
            <input id="cv-phone" className="form-control" type="tel" autoComplete="tel" value={cv.personal.phone} maxLength={40} placeholder="+995 5XX XX XX XX" aria-describedby="cv-phone-hint" onChange={e => setPersonal("phone", e.target.value)} />
          </Field>
          <Field id="cv-summary" label={t("Research statement")} hint={t("A few sentences on what you study and why it matters.")}>
            <textarea id="cv-summary" className="form-control" rows={5} value={cv.personal.summary} maxLength={SUMMARY_MAX} aria-describedby="cv-summary-hint cv-summary-count" onChange={e => setPersonal("summary", e.target.value)} />
          </Field>
        </div>
        <p id="cv-summary-count" className="field-hint cv-counter">{t("{n} / {max} characters", { n: summaryLength, max: SUMMARY_MAX })}</p>
      </section>

      <section className="dashboard-card cv-card" aria-labelledby="cv-interests-heading">
        <div className="card-heading"><h2 id="cv-interests-heading">{t("Research interests")}</h2></div>
        <div className="cv-switch-row">
          <div>
            <p id="cv-profile-interests-label">{t("Use the interests from My profile")}</p>
            <small id="cv-profile-interests-hint">{t("Change them once, under My profile → Research. Turn this off to write a different list for the CV.")}</small>
          </div>
          <Switch id="cv-profile-interests" checked={cv.useProfileInterests} labelledBy="cv-profile-interests-label" describedBy="cv-profile-interests-hint"
            onChange={useProfileInterests => change(current => ({
              ...current, useProfileInterests,
              // Starting a separate list: begin from the profile's, not from nothing
              interests: !useProfileInterests && current.interests.length === 0 ? [...profileInterests] : current.interests,
            }))} />
        </div>
        {cv.useProfileInterests ? (
          profileInterests.length ? (
            <ul className="keyword-chips" aria-label={t("Research interests from My profile")}>
              {profileInterests.map(interest => <li key={interest} className="keyword-chip">{interest}</li>)}
            </ul>
          ) : <p className="field-hint">{t("No research interests on your profile yet.")}</p>
        ) : (
          <KeywordInput
            id="cv-interests"
            keywords={cv.interests}
            onChange={interests => change(current => ({ ...current, interests }))}
            label={t("Research interests")}
            inputLabel={t("New research interest")}
            showAddButton={false}
            emptyText={t("No research interests yet. Add keywords that describe your research.")}
          />
        )}
        {cv.useProfileInterests && <Link className="field-hint cv-profile-link" to="/profile#research">{t("Edit them in My profile → Research")}</Link>}
      </section>

      <section className="dashboard-card cv-card" aria-labelledby="cv-profiles-heading">
        <div className="card-heading">
          <div>
            <h2 id="cv-profiles-heading">{t("Research profiles")}</h2>
            <p className="card-subtitle">{t("Links appear as badges under your name. Paste an ID or the full profile link.")}</p>
          </div>
        </div>
        <div className="form-grid">
          {PROFILE_DEFS.map(def => {
            const fromProfile = SERVER_IDENTIFIERS.find(item => item.key === def.key)
            if (fromProfile) {
              const value = profile?.identifiers[fromProfile.server] ?? ""
              return (
                <div key={def.key} className="form-field span-2 cv-profile-id">
                  <span className="cv-profile-id-label">{t(def.label)}</span>
                  <p>{value ? <a href={def.toUrl(value)} target="_blank" rel="noopener noreferrer">{value}<ExternalLink aria-hidden="true" /></a> : <span className="cv-profile-id-empty">{t("Not added")}</span>}</p>
                  <Link className="field-hint" to="/profile#identifiers">{value ? t("Change in My profile → Profiles and identifiers") : t("Add in My profile → Profiles and identifiers")}</Link>
                </div>
              )
            }
            const id = `cv-profile-${def.key}`
            const value = cv.profiles[def.key]
            const error = value && touched[def.key] ? def.validate(value) : null
            const valid = value && !def.validate(value)
            const hint = error ? undefined : t(def.hint, { site: def.site })
            return (
              <Field key={def.key} id={id} label={t(def.label)} span={2} hint={hint} error={error ? t("{error} It won't appear on your CV until it's fixed.", { error: t(error, { site: def.site }) }) : null}>
                <div className="cv-link-input">
                  <input
                    id={id}
                    className="form-control"
                    value={value}
                    inputMode={def.key === "scopus" ? "numeric" : undefined}
                    placeholder={def.placeholder}
                    spellCheck={false}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={describedBy(id, error, hint)}
                    onChange={e => setProfile(def.key, e.target.value)}
                    onBlur={() => {
                      if (value) setProfile(def.key, def.normalise(value))
                      setTouched(current => ({ ...current, [def.key]: true }))
                    }}
                  />
                  {valid && (
                    <a className="cv-link-open" href={def.toUrl(value)} target="_blank" rel="noopener noreferrer" aria-label={t("Open {label} profile in a new tab", { label: t(def.label) })}>
                      <CircleCheck aria-hidden="true" className="cv-link-ok" /><ExternalLink aria-hidden="true" />
                    </a>
                  )}
                </div>
              </Field>
            )
          })}
        </div>
      </section>

      <section className="dashboard-card cv-card" aria-labelledby="cv-metrics-heading">
        <div className="card-heading">
          <div>
            <h2 id="cv-metrics-heading">{t("Research metrics")}</h2>
            <p className="card-subtitle">{t("Optional. Shown as self-reported, with the source and date. Turn the section on in “Sections & layout”.")}</p>
          </div>
          <Button variant="outline" className="dashboard-button compact" disabled={metricsState.busy} onClick={() => void fillMetrics()}>
            {metricsState.busy ? <LoaderCircle className="cv-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}{t("Fill from Web of Science")}
          </Button>
        </div>
        <p className="section-notice" role="status">{metricsState.message}</p>
        <div className="form-grid">
          <Field id="cv-hindex" label={t("h-index")} span={1}>
            <input id="cv-hindex" className="form-control" inputMode="numeric" value={cv.metrics.hIndex} maxLength={4} onChange={e => setMetric("hIndex", e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field id="cv-citations" label={t("Total citations")} span={1}>
            <input id="cv-citations" className="form-control" inputMode="numeric" value={cv.metrics.citations} maxLength={7} onChange={e => setMetric("citations", e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field id="cv-metric-source" label={t("Source")} span={1}>
            <select id="cv-metric-source" className="form-control" value={cv.metrics.source} onChange={e => setMetric("source", e.target.value)}>
              {METRIC_SOURCES.map(source => <option key={source}>{source}</option>)}
            </select>
          </Field>
          <Field id="cv-metric-date" label={t("As of")} span={1}>
            <input id="cv-metric-date" className="form-control" type="month" value={cv.metrics.asOf} onChange={e => setMetric("asOf", e.target.value)} />
          </Field>
        </div>
      </section>
    </div>
  )
}
