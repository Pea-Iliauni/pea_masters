import { useT } from "@/lib/i18n"
import { useState } from 'react'
import { Link } from 'react-router'
import { BookOpen, ChevronDown, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { OUTPUT_KINDS, useOutputs, type ResearchOutput } from '@/lib/research-outputs'
import type { EvaluationEntry } from './evaluation-model'
import { outputInForm } from './output-in-form'

const DISMISSED_KEY = 'pea-evaluation-dismissed-outputs-v1'
const SHOWN = 5

function readDismissed(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]') as string[]) } catch { return new Set() }
}

/**
 * "From your profile": the research outputs on My profile from the evaluation's publication years that aren't in any
 * entry yet. Adding one opens a filled-in entry; "Not for this form" hides it (in this browser).
 */
export function FromProfile({ entries, years: { from, to }, locked, onAdd }: {
  entries: EvaluationEntry[]
  /** The publication years that count for the evaluation period */
  years: { from: number; to: number }
  locked: boolean
  onAdd: (output: ResearchOutput) => void
}) {
  const t = useT()
  const { status, outputs } = useOutputs()
  const [dismissed, setDismissed] = useState(readDismissed)
  const [expanded, setExpanded] = useState(false)

  if (status !== 'ready') return null
  const years = from === to ? String(from) : `${from}–${to}`
  if (outputs.length === 0) {
    return <p className="missing-card missing-quiet"><BookOpen aria-hidden="true" /><span>{t("Keep your publications, datasets and software on your profile, and add them to forms like this in one click:")} <Link to="/profile#outputs" className="text-action">{t("My profile → Research outputs")}</Link></span></p>
  }

  const missing = outputs.filter(output => output.year !== null && output.year >= from && output.year <= to
    && !dismissed.has(output.id) && !outputInForm(output, entries))
  if (missing.length === 0) return null
  const shown = expanded ? missing : missing.slice(0, SHOWN)
  const dismiss = (output: ResearchOutput) => {
    const next = new Set(dismissed).add(output.id)
    setDismissed(next)
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next])) } catch { /* only for this visit */ }
  }

  return <section className="missing-card" aria-labelledby="from-profile-heading">
    <div className="missing-heading">
      <BookOpen aria-hidden="true" />
      <div>
        <h2 id="from-profile-heading">{t(missing.length === 1 ? "{n} research output from {years} on your profile isn't in your form" : "{n} research outputs from {years} on your profile aren't in your form", { n: missing.length, years })}</h2>
        <p>{t(locked ? "From My profile → Research outputs. Add the ones that count for this evaluation (use “Update submission” first)." : "From My profile → Research outputs. Add the ones that count for this evaluation.")}</p>
      </div>
    </div>
    <ul className="missing-list">
      {shown.map(output => <li key={output.id}>
        <div>
          <p>{output.title}</p>
          <small>{[t(output.kind === 'publication' ? output.subtype : OUTPUT_KINDS[output.kind].label), output.venue, output.year, output.doi].filter(Boolean).join(' · ')}</small>
        </div>
        <div className="missing-actions">
          {!locked && <Button variant="outline" size="sm" aria-label={t("Add {title}", { title: output.title })} onClick={() => onAdd(output)}><Plus aria-hidden="true" />{t("Add")}</Button>}
          <Button variant="ghost" size="sm" aria-label={t("Not for this form: hide {title}", { title: output.title })} title={t("Doesn't count for this evaluation: hide it")} onClick={() => dismiss(output)}><X aria-hidden="true" />{t("Not for this form")}</Button>
        </div>
      </li>)}
    </ul>
    {missing.length > SHOWN && <button type="button" className="text-action missing-more" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      <ChevronDown aria-hidden="true" className={expanded ? 'missing-chevron-open' : undefined} />{expanded ? t("Show fewer") : t("Show all {n}", { n: missing.length })}
    </button>}
  </section>
}
