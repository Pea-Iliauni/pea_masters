import { msg, useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { Check, Info, Languages, Plus, Save, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { useQualifications } from "../qualifications/qualifications-store"
import { LANGUAGES, LEVELS } from "../qualifications/languages"
import type { Entry } from "../qualifications/sections"
import "@/components/forms/forms.css"
import "../qualifications/QualificationsPage.css"
import "../qualifications/LanguagesPage.css"

const SECTION_ID = "languages"
const SKILLS = [
  { key: "read", label: msg("Read") },
  { key: "write", label: msg("Write") },
  { key: "speak", label: msg("Speak") },
] as const

type Skill = (typeof SKILLS)[number]["key"]
type Row = { id: string; language: string } & Record<Skill, string>
type RowErrors = Partial<Record<keyof Row, boolean>>

const emptyRow = (): Row => ({ id: crypto.randomUUID(), language: "", read: "", write: "", speak: "" })
const toRow = (entry: Entry): Row => ({ id: entry.id, language: entry.values.language ?? "", read: entry.values.read ?? "", write: entry.values.write ?? "", speak: entry.values.speak ?? "" })
const isBlank = (row: Row) => !row.language && SKILLS.every(skill => !row[skill.key])

/** Languages: all of them edited at once in a table, with a level for reading, writing and speaking. */
export function LanguagesSection({ onEmptied }: { onEmptied: () => void }) {
  const t = useT()
  const { entries, replaceSection } = useQualifications()
  const saved = entries[SECTION_ID] ?? []
  const [rows, setRows] = useState<Row[]>(() => saved.length ? saved.map(toRow) : [emptyRow()])
  const [errors, setErrors] = useState<Record<string, RowErrors>>({})
  const [dirty, setDirty] = useState(false)
  const [notice, setNotice] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  const focusRowId = useRef<string | null>(null)

  // Move focus to the language select of a newly added row
  useEffect(() => {
    if (!focusRowId.current) return
    tableRef.current?.querySelector<HTMLSelectElement>(`#language-${focusRowId.current}`)?.focus()
    focusRowId.current = null
  }, [rows])

  // Warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const update = (id: string, key: keyof Row, value: string) => {
    setRows(current => current.map(row => row.id === id ? { ...row, [key]: value } : row))
    setDirty(true)
    setNotice(false)
    if (errors[id]?.[key]) setErrors(current => ({ ...current, [id]: { ...current[id], [key]: false } }))
  }

  const addRow = () => {
    const row = emptyRow()
    focusRowId.current = row.id
    setRows(current => [...current, row])
  }

  const removeRow = (id: string) => {
    setRows(current => current.length === 1 ? [emptyRow()] : current.filter(row => row.id !== id))
    setErrors(current => { const next = { ...current }; delete next[id]; return next })
    setDirty(true)
    setNotice(false)
  }

  const save = () => {
    const filled = rows.filter(row => !isBlank(row))
    const found: Record<string, RowErrors> = {}
    for (const row of filled) {
      const rowErrors: RowErrors = {}
      if (!row.language) rowErrors.language = true
      for (const skill of SKILLS) if (!row[skill.key]) rowErrors[skill.key] = true
      if (Object.keys(rowErrors).length) found[row.id] = rowErrors
    }
    setErrors(found)
    const firstInvalid = filled.find(row => found[row.id])
    if (firstInvalid) {
      const key = (["language", "read", "write", "speak"] as const).find(name => found[firstInvalid.id][name])
      tableRef.current?.querySelector<HTMLElement>(`#${key}-${firstInvalid.id}`)?.focus()
      return
    }

    // Rows that were saved before keep their id; new ones get one from the server
    setSaving(true)
    setSaveError(null)
    replaceSection(SECTION_ID, filled.map(row => ({
      ...(saved.some(entry => entry.id === row.id) ? { id: row.id } : {}),
      values: { language: row.language, read: row.read, write: row.write, speak: row.speak },
    })))
      .then(next => {
        setRows(next.length ? next.map(toRow) : [emptyRow()])
        setDirty(false)
        setNotice(true)
        if (next.length === 0) onEmptied()
      })
      .catch((cause: unknown) => setSaveError(cause instanceof ApiError ? t(cause.message) : t("Your languages couldn't be saved. Try again.")))
      .finally(() => setSaving(false))
  }

  const errorCount = Object.values(errors).filter(rowErrors => Object.values(rowErrors).some(Boolean)).length
  const chosenLanguages = new Set(rows.map(row => row.language).filter(Boolean))
  const count = saved.length

  return (
    <section id={SECTION_ID} className="profile-section" aria-labelledby="languages-heading">
      <div className="section-heading">
        <div className="section-title">
          <span className="section-icon" aria-hidden="true"><Languages /></span>
          <div>
            <h2 id="languages-heading">{t("Languages")}{count > 0 && <span className="count-badge">{count}</span>}</h2>
            <p>{t("Every language you read, write or speak, with your level for each skill.")}</p>
          </div>
        </div>
        <div className="page-actions">
          <span className="save-status" role="status">{notice && !dirty && <><Check aria-hidden="true" />{t("Languages saved")}</>}</span>
          <Button variant="outline" className="dashboard-button" onClick={addRow}><Plus />{t("Add language")}</Button>
          <Button className="dashboard-button" disabled={!dirty || saving} onClick={save}><Save />{saving ? t("Saving…") : t("Save")}</Button>
        </div>
      </div>

      {saveError && <p className="form-error-summary" role="alert">{saveError}</p>}
      {errorCount > 0 && (
        <p className="form-error-summary" role="alert">
          {t(errorCount === 1 ? "Complete the highlighted row: each language needs a level for reading, writing and speaking." : "Complete the highlighted rows: each language needs a level for reading, writing and speaking.")}
        </p>
      )}

      <div className="dashboard-card languages-card">
        <div ref={tableRef} className="languages-table" role="table" aria-label={t("Your languages")}>
          <div className="languages-row languages-head" role="row">
            <span role="columnheader">{t("Language")}</span>
            {SKILLS.map(skill => <span key={skill.key} role="columnheader">{t(skill.label)}</span>)}
            <span role="columnheader"><span className="sr-only">{t("Actions")}</span></span>
          </div>

          {rows.map((row, index) => {
            const rowErrors = errors[row.id] ?? {}
            const name = row.language ? t(row.language) : t("row {n}", { n: index + 1 })
            return (
              <div key={row.id} className="languages-row" role="row">
                <div role="cell" className="languages-cell" data-label={t("Language")}>
                  <select id={`language-${row.id}`} className="form-control" aria-label={t("Language, row {n}", { n: index + 1 })}
                    aria-invalid={rowErrors.language || undefined} data-empty={!row.language || undefined}
                    value={row.language} onChange={e => update(row.id, "language", e.target.value)}>
                    <option value="" disabled>{t("Select language…")}</option>
                    {LANGUAGES.map(language => (
                      // A language can only be listed once
                      <option key={language} value={language} disabled={language !== row.language && chosenLanguages.has(language) && language !== "Other"}>{t(language)}</option>
                    ))}
                  </select>
                </div>
                {SKILLS.map(skill => (
                  <div key={skill.key} role="cell" className="languages-cell" data-label={t(skill.label)}>
                    <select id={`${skill.key}-${row.id}`} className="form-control" aria-label={t("{skill} level for {name}", { skill: t(skill.label), name })}
                      aria-invalid={rowErrors[skill.key] || undefined} data-empty={!row[skill.key] || undefined}
                      value={row[skill.key]} onChange={e => update(row.id, skill.key, e.target.value)}>
                      <option value="" disabled>{t("Level…")}</option>
                      {LEVELS.map(level => <option key={level.value} value={level.value}>{t(level.label)}</option>)}
                    </select>
                  </div>
                ))}
                <div role="cell" className="languages-cell languages-remove">
                  <Button variant="outline" size="icon" className="icon-button danger" aria-label={t("Remove {name}", { name })} onClick={() => removeRow(row.id)}><Trash2 /></Button>
                </div>
              </div>
            )
          })}
        </div>
        <p className="languages-note"><Info aria-hidden="true" />{t("Levels follow the CEFR scale (A1-C2). Choose “Native” for your first language.")}</p>
      </div>
    </section>
  )
}
