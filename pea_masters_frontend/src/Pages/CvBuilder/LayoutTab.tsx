import { msg, useT } from "@/lib/i18n"
import { useState } from "react"
import { ArrowDown, ArrowUp, Download, RotateCcw, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SECTION_META, initialCv, normaliseCv, type CvData, type SectionId, type Template } from "./cv-model"
import { ConfirmDialog } from "./cv-ui"
import { downloadText, type ChangeCv } from "./form-utils"

const TEMPLATES: { value: Template; label: string; description: string }[] = [
  { value: "classic", label: msg("Classic"), description: msg("Serif headings, centred header. The traditional academic look.") },
  { value: "modern", label: msg("Modern"), description: msg("Clean sans-serif with ISU red accents.") },
  { value: "compact", label: msg("Compact"), description: msg("Smaller type and spacing for long publication lists.") },
  { value: "sidebar", label: msg("Side column"), description: msg("Name, contact and research profiles in a column beside the sections.") },
  { value: "timeline", label: msg("Timeline"), description: msg("Section titles in a margin on the left; entries line up beside them.") },
  { value: "minimal", label: msg("Minimal"), description: msg("Light type, no lines, plenty of white space.") },
  { value: "banner", label: msg("Banner"), description: msg("A dark band across the top with your name in white.") },
]

type Props = {
  cv: CvData
  change: ChangeCv
  counts: Partial<Record<SectionId, number>>
  /** Replaces the whole CV (import / reset) */
  replace: (cv: CvData, message: string) => void
}

/** "Sections & layout" tab: template, which sections to show and in what order, backup. */
export function LayoutTab({ cv, change, counts, replace }: Props) {
  const t = useT()
  const [pending, setPending] = useState<{ kind: "import"; data: CvData } | { kind: "reset" } | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  const move = (index: number, step: -1 | 1) => change(current => {
    const sections = [...current.sections]
    const target = index + step
    if (target < 0 || target >= sections.length) return current
    ;[sections[index], sections[target]] = [sections[target], sections[index]]
    return { ...current, sections }
  })

  const toggle = (id: SectionId) => change(current => ({
    ...current,
    sections: current.sections.map(section => section.id === id ? { ...section, enabled: !section.enabled } : section),
  }))

  const readBackup = async (file: File | undefined) => {
    if (!file) return
    setImportError(null)
    try {
      const data = normaliseCv(JSON.parse(await file.text()))
      if (!data) throw new Error("not a CV backup")
      setPending({ kind: "import", data })
    } catch {
      setImportError(msg("This file isn't a CV backup from this page. Choose a file exported with “Export backup”."))
    }
  }

  return (
    <div className="cv-tab-panel">
      <section className="dashboard-card cv-card" aria-labelledby="cv-template-heading">
        <div className="card-heading"><h2 id="cv-template-heading">{t("Template")}</h2></div>
        <div className="cv-templates" role="radiogroup" aria-labelledby="cv-template-heading">
          {TEMPLATES.map(template => (
            <label key={template.value} className="cv-template-option">
              <input type="radio" name="cv-template" className="sr-only" checked={cv.template === template.value} onChange={() => change(current => ({ ...current, template: template.value }))} />
              <span className={`cv-template-thumb thumb-${template.value}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>
              <span className="cv-template-name">{t(template.label)}</span>
              <span className="cv-template-description">{t(template.description)}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="dashboard-card cv-card" aria-labelledby="cv-sections-heading">
        <div className="card-heading">
          <div>
            <h2 id="cv-sections-heading">{t("Sections")}</h2>
            <p className="card-subtitle">{t("Choose what goes on your CV and in which order. Sections from your profile update when you edit them there.")}</p>
          </div>
        </div>
        <ol className="cv-section-list">
          {cv.sections.map((section, index) => {
            const meta = SECTION_META[section.id]
            const count = counts[section.id] ?? 0
            const id = `cv-section-${section.id}`
            return (
              <li key={section.id} className={section.enabled ? "" : "is-off"}>
                <input id={id} type="checkbox" className="cv-switch" checked={section.enabled} onChange={() => toggle(section.id)} aria-describedby={`${id}-source`} />
                <label htmlFor={id} className="cv-section-label">
                  <span>{t(meta.label)}</span>
                  <small id={`${id}-source`}>{count === 0 ? t("Nothing to show yet · {source}", { source: t(meta.source) }) : t(meta.source)}</small>
                </label>
                <span className="count-badge" aria-label={t(count === 1 ? "{n} entry" : "{n} entries", { n: count })}>{count}</span>
                <div className="cv-move">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Move {label} up", { label: t(meta.label) })} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={t("Move {label} down", { label: t(meta.label) })} disabled={index === cv.sections.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
                </div>
              </li>
            )
          })}
        </ol>
      </section>

      <section className="dashboard-card cv-card" aria-labelledby="cv-backup-heading">
        <div className="card-heading">
          <div>
            <h2 id="cv-backup-heading">{t("Backup")}</h2>
            <p className="card-subtitle">{t("Your CV is saved in PEA. A backup is a file with a copy of it on your computer.")}</p>
          </div>
        </div>
        <div className="cv-backup-actions">
          <Button variant="outline" className="dashboard-button compact" onClick={() => downloadText(`cv-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(cv, null, 2))}><Download />{t("Export backup")}</Button>
          <label className="dashboard-button compact cv-file-button">
            <Upload aria-hidden="true" />{t("Import backup")}
            <input type="file" accept="application/json,.json" className="sr-only" onChange={e => { void readBackup(e.target.files?.[0]); e.target.value = "" }} />
          </label>
          <Button variant="ghost" className="dashboard-button compact cv-reset" onClick={() => setPending({ kind: "reset" })}><RotateCcw />{t("Start over")}</Button>
        </div>
        {importError && <p className="field-error" role="alert">{t(importError)}</p>}
      </section>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === "reset" ? t("Start over?") : t("Replace your CV with this backup?")}
        description={pending?.kind === "reset" ? t("Your statement, talks, links and layout choices on this page will be cleared. Your profile pages aren't affected.") : t("Everything on this page will be replaced with the backup. Export a backup first if you want to keep the current version.")}
        confirmLabel={pending?.kind === "reset" ? t("Start over") : t("Replace")}
        danger
        onCancel={() => setPending(null)}
        onConfirm={() => {
          // Visibility never changes through an import: going public always needs the explicit confirmation
          if (pending?.kind === "import") replace({ ...pending.data, visibility: cv.visibility }, t("Backup imported."))
          else replace(initialCv, t("CV cleared. It is private again."))
          setPending(null)
        }}
      />
    </div>
  )
}
