import { useT } from "@/lib/i18n"
import { useId, useRef, useState } from "react"
import { AlertTriangle, Check, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/Pages/CvBuilder/cv-ui"
import { derivePalette, isHex, MAX_NAME, MAX_PALETTES, type CustomPalette, type PaletteInput, type PaletteMode } from "@/lib/palette"
import { customThemeId } from "@/lib/themes"

/** The colours a new palette starts with, and any palette goes back to with "Reset colours" */
const START_COLOURS = { accent: "#16697a", background: "#ede7e3", highlight: null }

/**
 * Settings > Customization > Your palettes: palettes people make from two or three colours (src/lib/palette.ts).
 * They are kept in this browser only. The editor previews a palette across the whole app while it is open.
 */
export function PalettesSection({ theme, palettes, storageFailed, onChoose, onSave, onDelete, onPreview }: {
  theme: string
  palettes: CustomPalette[]
  /** The browser refused to store the last change */
  storageFailed: boolean
  onChoose: (theme: string) => void
  /** Saves the palette and starts using it */
  onSave: (palette: CustomPalette) => void
  onDelete: (palette: CustomPalette) => void
  /** Shows a palette across the app while it is edited; null puts the chosen theme back */
  onPreview: (input: PaletteInput | null) => void
}) {
  const t = useT()
  const [editing, setEditing] = useState<CustomPalette | null>(null)
  const [deleting, setDeleting] = useState<CustomPalette | null>(null)
  const createButton = useRef<HTMLButtonElement>(null)
  const full = palettes.length >= MAX_PALETTES

  // Back to "Create palette" once the editor has gone (the button is enabled again on the next render)
  const refocus = () => requestAnimationFrame(() => createButton.current?.focus())
  const open = (palette: CustomPalette) => {
    setEditing(palette)
    onPreview(palette)
  }
  const close = () => {
    setEditing(null)
    onPreview(null)
    refocus()
  }
  const create = () => open({
    id: crypto.randomUUID(), name: t("My palette {n}", { n: palettes.length + 1 }), mode: "light",
    ...START_COLOURS,
  })

  return (
    <section className="dashboard-card settings-card" aria-labelledby="palettes-heading">
      <div className="card-heading">
        <h2 id="palettes-heading">{t("Your palettes")}</h2>
        <Button ref={createButton} variant="outline" className="dashboard-button settings-small-button" disabled={full || editing !== null} onClick={create}>
          <Plus />{t("Create palette")}
        </Button>
      </div>
      <p className="settings-card-intro" id="palettes-hint">
        {t("Pick two or three colours and PEA builds a theme from them, keeping every text and button readable. Palettes are kept in this browser only: nobody else sees them, and they don't follow you to another computer.")}
        {full && ` ${t("You have {n} palettes, the most this browser keeps; delete one to make another.", { n: MAX_PALETTES })}`}
      </p>
      {storageFailed && (
        <p className="form-error-summary" role="alert">
          {t("This browser won't store palettes (private browsing or blocked site data), so they last until you close PEA.")}
        </p>
      )}

      {editing ? (
        <PaletteEditor key={editing.id} palette={editing} isNew={!palettes.some(p => p.id === editing.id)}
          onChange={onPreview} onCancel={close} onSave={palette => { onSave(palette); setEditing(null); refocus() }} />
      ) : palettes.length > 0 && (
        <div className="theme-grid" role="radiogroup" aria-labelledby="palettes-heading" aria-describedby="palettes-hint">
          {palettes.map(palette => {
            const id = customThemeId(palette)
            const selected = theme === id
            const { tokens } = derivePalette(palette)
            return (
              <div key={palette.id} className="palette-card">
                <label className="theme-option">
                  <input type="radio" name="theme" value={id} checked={selected} onChange={() => onChoose(id)} className="sr-only" />
                  <span className="theme-swatches" aria-hidden="true">
                    {[tokens.canvas, tokens.surface, tokens.accent, tokens.ring, tokens.text].map((hex, i) => <span key={i} style={{ background: hex }} />)}
                  </span>
                  <span className="theme-option-body">
                    <span className="theme-option-title">
                      <span className="palette-name">{palette.name}</span>
                      <span className="theme-mode">{palette.mode === "dark" ? t("Dark") : t("Light")}</span>
                      {selected && <Check className="theme-selected" aria-hidden="true" />}
                    </span>
                  </span>
                </label>
                <div className="palette-card-actions">
                  <Button variant="outline" className="dashboard-button settings-small-button" onClick={() => open(palette)}
                    aria-label={t("Edit {name}", { name: palette.name })}><Pencil />{t("Edit")}</Button>
                  <Button variant="outline" className="dashboard-button settings-small-button" onClick={() => setDeleting(palette)}
                    aria-label={t("Delete {name}", { name: palette.name })}><Trash2 />{t("Delete")}</Button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmDialog open={deleting !== null} title={t("Delete “{name}”?", { name: deleting?.name ?? "" })} confirmLabel={t("Delete palette")} danger
        description={deleting && theme === customThemeId(deleting) ? t("You're using this palette; PEA goes back to PEA Light.") : t("It's removed from this browser.")}
        onCancel={() => setDeleting(null)}
        onConfirm={() => { if (deleting) onDelete(deleting); setDeleting(null) }} />
    </section>
  )
}

function PaletteEditor({ palette, isNew, onChange, onCancel, onSave }: {
  palette: CustomPalette
  isNew: boolean
  onChange: (input: PaletteInput) => void
  onCancel: () => void
  onSave: (palette: CustomPalette) => void
}) {
  const t = useT()
  const [draft, setDraft] = useState(palette)
  const [highlightOn, setHighlightOn] = useState(palette.highlight !== null)
  const [lastHighlight, setLastHighlight] = useState(palette.highlight ?? palette.accent)
  const name = draft.name.trim()
  const derived = derivePalette(draft)

  const change = (next: Partial<CustomPalette>) => {
    const updated = { ...draft, ...next }
    setDraft(updated)
    onChange(updated)
  }

  /** Just the colours: the name and the brightness stay as chosen */
  const resetColours = () => {
    setHighlightOn(false)
    setLastHighlight(START_COLOURS.accent)
    change(START_COLOURS)
  }

  return (
    <div className="palette-editor">
      <div className="palette-editor-fields">
        <div className="form-field">
          <label htmlFor="palette-name">{t("Name")}</label>
          <input id="palette-name" className="form-control" value={draft.name} maxLength={MAX_NAME} autoFocus
            aria-invalid={name ? undefined : true} aria-describedby="palette-name-hint"
            onChange={event => change({ name: event.target.value })} />
          <p id="palette-name-hint" className={name ? "field-hint" : "field-error"}>{name ? t("Only you see it.") : t("Give the palette a name.")}</p>
        </div>

        <fieldset className="form-field palette-mode">
          <legend>{t("Brightness")}</legend>
          <div className="palette-mode-options">
            {(["light", "dark"] as PaletteMode[]).map(mode => (
              <label key={mode} className="palette-mode-option">
                <input type="radio" name="palette-mode" value={mode} checked={draft.mode === mode} onChange={() => change({ mode })} />
                <span>{mode === "light" ? t("Light") : t("Dark")}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <ColourField label={t("Accent colour")} hint={t("Buttons, links and selected items.")} value={draft.accent}
          onChange={accent => change({ accent })} />
        <ColourField label={t("Background colour")} hint={t("Tints the page and cards. PEA sets how light or dark they are, so text stays readable.")}
          value={draft.background} onChange={background => change({ background })} />

        <div className="form-field">
          <label className="palette-checkbox">
            <input type="checkbox" checked={highlightOn} onChange={event => {
              setHighlightOn(event.target.checked)
              change({ highlight: event.target.checked ? lastHighlight : null })
            }} />
            <span>{t("Use a second colour for focus rings and highlights")}</span>
          </label>
          {highlightOn && draft.highlight !== null && (
            <ColourField label={t("Highlight colour")} hint={t("Otherwise the accent is used.")} value={draft.highlight}
              onChange={highlight => { setLastHighlight(highlight); change({ highlight }) }} />
          )}
        </div>

        <div>
          <Button variant="outline" className="dashboard-button settings-small-button" onClick={resetColours}><RotateCcw />{t("Reset colours")}</Button>
        </div>
      </div>

      <div className="palette-editor-side">
        <PaletteSample />

        {derived.adjustments.length > 0 && (
          <div className="palette-adjustments">
            <p className="palette-subheading">{t("What PEA adjusted")}</p>
            <ul>
              {derived.adjustments.map(item => (
                <li key={item.label}>
                  <span className="palette-change" aria-hidden="true">
                    <span className="palette-dot" style={{ background: item.from }} />→<span className="palette-dot" style={{ background: item.to }} />
                  </span>
                  <span><strong>{t(item.label)}</strong> {item.from} → {item.to}. {t(item.why)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="palette-subheading" id="palette-checks-heading">{t("Readability checks")}</p>
          <ul className="palette-checks" aria-labelledby="palette-checks-heading">
            {derived.checks.map(check => {
              const ok = check.ratio >= check.needed
              return (
                <li key={check.label} className={ok ? "palette-check-ok" : "palette-check-bad"}>
                  {ok ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
                  <span className="palette-check-label">{t(check.label)}</span>
                  <span className="palette-check-ratio">
                    {check.ratio.toFixed(1)} : 1 <small>{t("(needs {needed})", { needed: check.needed })}</small>
                    <span className="sr-only">{ok ? t(", passes") : t(", fails")}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <div className="palette-editor-actions">
        <Button variant="outline" className="dashboard-button" onClick={onCancel}>{t("Cancel")}</Button>
        <Button className="dashboard-button" disabled={!name} onClick={() => onSave({ ...draft, name })}>
          <Check />{isNew ? t("Save and use palette") : t("Save palette")}
        </Button>
      </div>
    </div>
  )
}

/** A colour picker with the colour as text beside it, which can be typed or pasted (#1a6b7c) */
function ColourField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (hex: string) => void }) {
  const t = useT()
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  const shown = typed ?? value
  const typedHex = typed === null ? null : (typed.trim().startsWith("#") ? typed.trim() : `#${typed.trim()}`).toLowerCase()
  const invalid = typedHex !== null && !isHex(typedHex)
  return (
    <div className="form-field">
      <label htmlFor={`${id}-text`}>{label}</label>
      <div className="palette-colour">
        <input type="color" className="palette-swatch-input" value={value} aria-label={t("{label}: pick", { label })}
          onChange={event => { setTyped(null); onChange(event.target.value) }} />
        <input id={`${id}-text`} className="form-control palette-hex" value={shown} spellCheck={false} maxLength={7}
          aria-invalid={invalid ? true : undefined} aria-describedby={`${id}-hint`}
          onChange={event => {
            setTyped(event.target.value)
            const hex = (event.target.value.trim().startsWith("#") ? event.target.value.trim() : `#${event.target.value.trim()}`).toLowerCase()
            if (isHex(hex)) onChange(hex)
          }}
          onBlur={() => setTyped(null)} />
      </div>
      <p id={`${id}-hint`} className={invalid ? "field-error" : "field-hint"}>{invalid ? t("A colour looks like #1a6b7c.") : hint}</p>
    </div>
  )
}

/** A few of the app's parts, drawn with the colours being edited (the whole app shows them too) */
function PaletteSample() {
  const t = useT()
  return (
    <div className="palette-sample" inert aria-hidden="true">
      <p className="palette-sample-title">{t("Spring 2027 evaluation")}</p>
      <p className="palette-sample-muted">{t("Due 30 June · 3 entries need attention")}</p>
      <p className="palette-sample-body">{t("Your form is almost ready.")} <span className="palette-sample-link">{t("Open the form")}</span></p>
      <div className="palette-sample-row">
        <span className="palette-sample-selected">{t("Selected item")}</span>
        <span className="palette-badge palette-badge-success">{t("Approved")}</span>
        <span className="palette-badge palette-badge-warning">{t("Due soon")}</span>
        <span className="palette-badge palette-badge-danger">{t("Returned")}</span>
        <span className="palette-badge palette-badge-info">{t("New")}</span>
      </div>
      <div className="palette-sample-row">
        <Button className="dashboard-button" tabIndex={-1}>{t("Submit")}</Button>
        <Button variant="outline" className="dashboard-button" tabIndex={-1}>{t("Save draft")}</Button>
        <span className="palette-sample-ring">{t("Focused")}</span>
        <span className="palette-sample-error"><AlertTriangle aria-hidden="true" />{t("This field is required.")}</span>
      </div>
    </div>
  )
}
