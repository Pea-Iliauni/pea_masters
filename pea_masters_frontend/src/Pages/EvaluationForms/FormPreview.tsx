import { useT } from "@/lib/i18n"
import { EvaluationIcon as Icon } from "@/Pages/EvaluationForm/EvaluationModal"
import type { FormInput, Localized } from "@/lib/evaluations"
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
            const rate = item.variable_points !== null ? t("Points per entry") : t("{points} per entry", { points: pts(item.points) })
            const limits = [item.max_points !== null && t("max {max}", { max: pts(item.max_points) }), item.max_entries !== null && t("up to {n} entries", { n: item.max_entries })].filter(Boolean).join(" · ")
            return (
              <section key={item.id} className="evaluation-record" aria-labelledby={`preview-${item.id}`}>
                <div className="evaluation-record-header">
                  <span className="evaluation-record-icon"><Icon name={item.icon} /></span>
                  <div className="evaluation-record-title">
                    <h2 id={`preview-${item.id}`}>{item.code && <span className="evaluation-record-code">{item.code}</span>}{main(item.name) || t("Untitled item")}</h2>
                    {other(item.name) && <small lang={otherLang}>{other(item.name)}</small>}
                  </div>
                  <div className="evaluation-subtotal"><p>{rate}{limits && ` · ${limits}`}</p><strong>{t("Subtotal: {points}", { points: pts(0) })}</strong></div>
                </div>
                {(item.hint || item.variable_points) && (
                  <div className="form-preview-notes">
                    {item.variable_points && <p><strong>{t("How points are worked out:")}</strong> {t(item.variable_points)}</p>}
                    {item.hint && <p><strong>{t("What to write:")}</strong> {t(item.hint)}</p>}
                  </div>
                )}
              </section>
            )
          })}
        </section>
      ))}
    </div>
  )
}
