import { useT } from "@/lib/i18n"
import { EvaluationIcon as Icon } from "@/Pages/EvaluationForm/EvaluationModal"
import type { FormInput, FormPart, Localized } from "@/lib/evaluations"
import { useLanguage } from "@/lib/language-context"
import { localName } from "@/lib/people"
import { points } from "./form-draft"
import "@/Pages/EvaluationForm/EvaluationForm.css"

/** The form as researchers will see it, using the evaluation page's own cards (without entries). */
export function FormPreview({ form }: { form: FormInput }) {
  const t = useT()
  const { language } = useLanguage()
  const pts = (value: number) => points(value, t)
  /** The name in the site's language, and in the other one when there are both */
  const main = (name: Localized) => localName(name, language).trim()
  const other = (name: Localized) => { const text = language === "KA" ? name.en : name.ka; return text && text !== main(name) ? text : "" }
  const otherLang = language === "KA" ? "en" : "ka"
  const { structure } = form
  const headings = (part: FormPart) => new Set(part.items.map(item => item.parent).filter(Boolean))
  const longText = (value?: Localized) => (value ? localName(value, language).trim() : "")
  return (
    <div className="form-preview">
      <div className="dashboard-card form-preview-intro">
        <h2>{main(form.name) || t("Untitled form")}</h2>
        {other(form.name) && <p lang={otherLang} className="muted">{other(form.name)}</p>}
        {form.description && <p>{form.description}</p>}
        <p className="form-preview-rules">
          {[
            structure.total_minimum !== null ? t("At least {points} in total.", { points: pts(structure.total_minimum) }) : t("No minimum total."),
            ...structure.parts.filter(part => part.min !== null).map(part => t("At least {points} in {part}.", { points: pts(part.min!), part: main(part.name) || t("this part") })),
            ...structure.parts.filter(part => part.cap !== null).map(part => t("{part} counts up to {points}.", { points: pts(part.cap!), part: main(part.name) || t("A part") })),
          ].join(" ")}
        </p>
      </div>

      {structure.parts.map(part => (
        <section key={part.id} className="evaluation-records" aria-label={main(part.name) || t("Part")}>
          <div className="evaluation-part-header">
            <div>
              <h2>{part.numeral && `${part.numeral}. `}{main(part.name) || t("Untitled part")}{other(part.name) && <small lang={otherLang}>{other(part.name)}</small>}</h2>
              {part.rule && <p>{t(part.rule)}</p>}
            </div>
            {part.min !== null ? (
              <div className="evaluation-part-score">
                <strong>{pts(part.min)}</strong>
                <span>{part.cap !== null ? t("needed · counts up to {points}", { points: pts(part.cap) }) : t("needed")}</span>
              </div>
            ) : part.cap !== null && (
              <div className="evaluation-part-score"><span>{t("Counts up to {points}", { points: pts(part.cap) })}</span></div>
            )}
          </div>
          {part.items.map(item => {
            const desc = longText(item.description), start = longText(item.default_text)
            if (headings(part).has(item.id)) {
              return (
                <div key={item.id} className="evaluation-heading">
                  <div className="evaluation-heading-title">
                    <h3>{item.code && <span className="evaluation-record-code">{item.code}</span>}{main(item.name) || t("Untitled item")}</h3>
                    {other(item.name) && <small lang={otherLang}>{other(item.name)}</small>}
                    {desc && <p>{desc}</p>}
                  </div>
                  <div className="evaluation-subtotal"><p>{item.max_points !== null ? t("Its sub-items together: max {max}", { max: pts(item.max_points) }) : t("Its sub-items together")}</p></div>
                </div>
              )
            }
            const rate = item.variable_points !== null ? t("Points per entry") : t("{points} per entry", { points: pts(item.points) })
            const limits = [item.max_points !== null && t("max {max}", { max: pts(item.max_points) }), item.max_entries !== null && t("up to {n} entries", { n: item.max_entries })].filter(Boolean).join(" · ")
            return (
              <section key={item.id} className={`evaluation-record${item.parent ? " evaluation-record-sub" : ""}`} aria-labelledby={`preview-${item.id}`}>
                <div className="evaluation-record-header">
                  <span className="evaluation-record-icon"><Icon name={item.icon} /></span>
                  <div className="evaluation-record-title">
                    <h2 id={`preview-${item.id}`}>{item.code && <span className="evaluation-record-code">{item.code}</span>}{main(item.name) || t("Untitled item")}</h2>
                    {other(item.name) && <small lang={otherLang}>{other(item.name)}</small>}
                  </div>
                  <div className="evaluation-subtotal"><p>{rate}{limits && ` · ${limits}`}</p><strong>{t("Subtotal: {points}", { points: pts(0) })}</strong></div>
                </div>
                {desc && <p className="evaluation-record-description">{desc}</p>}
                {item.variable_points && <div className="form-preview-notes"><p><strong>{t("How points are worked out:")}</strong> {t(item.variable_points)}</p></div>}
                {item.hint && (item.code
                  ? <p className="evaluation-record-indicator"><span className="evaluation-record-code">{item.code}.1</span><span><strong>{t("Performance indicator")}</strong> {t(item.hint)}</span></p>
                  : <div className="form-preview-notes"><p><strong>{t("What to write:")}</strong> {t(item.hint)}</p></div>)}
                {start && <div className="form-preview-notes"><p className="form-preview-start"><strong>{t("New entries start with:")}</strong> {start}</p></div>}
              </section>
            )
          })}
        </section>
      ))}
    </div>
  )
}
