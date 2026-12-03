/** Statistics → Analyse → Several variables: choosing the method and its variables */
import { useT } from "@/lib/i18n"
import { METHODS, offered, plainVariables, type Method, type SeveralChoice } from "@/lib/several"
import type { Variable } from "@/lib/statistics"
import { useGroupWords, useWords } from "./words"

export function SeveralForm({ choice, variables, onChange }: { choice: SeveralChoice; variables: Variable[]; onChange: (choice: SeveralChoice) => void }) {
  const t = useT()
  const g = useWords()
  const groupWord = useGroupWords()
  const list = offered(choice, variables)
  const ticked = plainVariables(choice, variables)
  const most = choice.method === "anova" ? 2 : 12
  const groups = [...new Set(list.map(v => v.group))]
  const explains = choice.method === "regression" || choice.method === "anova"
  return (
    <div className="stats-methods">
      <div className="stats-set-fields">
        <div className="form-field">
          <label htmlFor="stats-method">{t("Method")}</label>
          <select id="stats-method" className="form-control" aria-describedby="stats-method-hint" value={choice.method} onChange={event => onChange({ ...choice, method: event.target.value as Method })}>
            {METHODS.map(m => <option key={m.value} value={m.value}>{t(m.title)}</option>)}
          </select>
          <p id="stats-method-hint" className="field-hint">{t(METHODS.find(m => m.value === choice.method)?.hint ?? "")}.</p>
        </div>
        {explains && (
          <div className="form-field">
            <label htmlFor="stats-outcome">{t("Number to explain")}</label>
            <select id="stats-outcome" className="form-control" value={choice.outcome} onChange={event => onChange({ ...choice, outcome: event.target.value })}>
              {variables.filter(v => v.kind === "number").map(v => <option key={v.key} value={v.key}>{g(v.label)}</option>)}
            </select>
          </div>
        )}
        {choice.method === "clusters" && (
          <div className="form-field">
            <label htmlFor="stats-clusters">{t("Number of groups")}</label>
            <select id="stats-clusters" className="form-control" value={choice.clusters ?? ""} onChange={event => onChange({ ...choice, clusters: event.target.value ? Number(event.target.value) : null })}>
              <option value="">{t("The number that fits best")}</option>
              {[2, 3, 4, 5, 6].map(k => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
        )}
      </div>
      <fieldset className="stats-checks">
        <legend>{[choice.method === "regression" ? t("Explain it with") : choice.method === "anova" ? t("The two categories") : t("Variables"), t("({n} chosen, up to {most})", { n: ticked.length, most })].join(" ")}</legend>
        {groups.map(group => (
          <div key={group}>
            <p className="stats-checks-group">{groupWord(group)}</p>
            <div className="stats-check-grid">
              {list.filter(v => v.group === group).map(v => (
                <label key={v.key} className="stats-include">
                  <input type="checkbox" checked={ticked.includes(v.key)} disabled={!ticked.includes(v.key) && ticked.length >= most}
                    onChange={event => onChange({ ...choice, variables: event.target.checked ? [...ticked, v.key] : ticked.filter(k => k !== v.key) })} />
                  <span>{g(v.label)}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
      {choice.method !== "anova" && (
        <label className="stats-include">
          <input type="checkbox" checked={choice.impute} onChange={event => onChange({ ...choice, impute: event.target.checked })} />
          <span>{t("Fill missing numbers with the median, instead of leaving those people out")}</span>
        </label>
      )}
    </div>
  )
}
