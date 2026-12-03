/** A report's look: its colour and language */
import { useT } from "@/lib/i18n"
import { COLOURS, type Colour } from "@/lib/report-model"

export function ColourPicker({ name, value, none, onChange }: { name: string; value: Colour | null | undefined; none: string; onChange: (colour: Colour | null) => void }) {
  const t = useT()
  return (
    <fieldset className="report-colours">
      <legend>{name}</legend>
      <div>
        {[null, ...COLOURS].map(colour => (
          <label key={colour ?? "none"} title={colour ? t(colour) : none} className={`report-colour chart-colour-${colour ?? "none"}`}>
            <input type="radio" className="sr-only" name={name} checked={(value ?? null) === colour} onChange={() => onChange(colour)} />
            <span aria-hidden="true" /><span className="sr-only">{colour ? t(colour) : none}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function LookPane({ colour, language, onColour, onLanguage }: {
  colour: Colour | null; language: "en" | "ka"; onColour: (colour: Colour | null) => void; onLanguage: (language: "en" | "ka") => void
}) {
  const t = useT()
  return (
    <section className="report-pane" aria-labelledby="look-heading">
      <h2 id="look-heading" className="stats-card-title">{t("Look of the report")}</h2>
      <ColourPicker name={t("Chart colour")} value={colour} none={t("theme")} onChange={onColour} />
      <div className="form-field">
        <label htmlFor="report-language">{t("Report language")}</label>
        <select id="report-language" className="form-control" value={language} onChange={event => onLanguage(event.target.value as "en")}><option value="en">English</option><option value="ka">ქართული</option></select>
        {language === "ka" && <p className="field-hint">{t("The blocks, PDF and Excel are in Georgian. Your own titles, texts and notes stay as you wrote them.")}</p>}
      </div>
    </section>
  )
}
