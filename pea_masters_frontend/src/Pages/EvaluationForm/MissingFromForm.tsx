import { msg, useT } from "@/lib/i18n"
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ChevronDown, LoaderCircle, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { fetchMyDocuments, findDoi, titleKey, type WosArticle } from '@/lib/wos'
import type { EvaluationEntry } from './evaluation-model'

const DISMISSED_KEY = 'pea-evaluation-dismissed-wos-v1'
const SHOWN = 5

const articleKey = (article: WosArticle) => article.doi || `title:${titleKey(article.title ?? '')}`

function readDismissed(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]') as string[]) } catch { return new Set() }
}

/** Whether an article is already somewhere in the form: by DOI, or its title inside an entry's citation */
function inForm(article: WosArticle, entries: EvaluationEntry[]) {
  const title = titleKey(article.title ?? '')
  return entries.some(entry => {
    const doi = entry.wos?.doi ?? findDoi(entry.detail) ?? findDoi(entry.description)
    if (article.doi && doi === article.doi) return true
    return title.length > 12 && titleKey(entry.description).includes(title)
  })
}

type State = { status: 'loading' } | { status: 'ready'; documents: WosArticle[] } | { status: 'no-identifier' } | { status: 'off' } | { status: 'error'; message: string }

/**
 * "Missing from your form": the researcher's Web of Science documents from the evaluation years that aren't in any
 * entry yet, found by the ResearcherID / ORCID iD on their profile. Adding one opens a filled-in entry.
 */
export function MissingFromForm({ entries, onProfile, years: { from, to }, locked, onAdd }: {
  entries: EvaluationEntry[]
  /** DOIs on My profile → Research outputs: "From your profile" offers those, so they aren't listed here too */
  onProfile: Set<string>
  /** The publication years that count for the evaluation period */
  years: { from: number; to: number }
  locked: boolean; onAdd: (article: WosArticle) => void
}) {
  const t = useT()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [dismissed, setDismissed] = useState(readDismissed)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchMyDocuments({ from, to })
      .then(result => { if (!cancelled) setState({ status: 'ready', documents: result.documents }) })
      .catch((cause: unknown) => {
        if (cancelled) return
        if (cause instanceof ApiError && cause.code === 'no_researcher_id') setState({ status: 'no-identifier' })
        else if (cause instanceof ApiError && cause.code === 'wos_not_configured') setState({ status: 'off' })
        else setState({ status: 'error', message: cause instanceof ApiError ? cause.message : msg("Web of Science couldn't be reached.") })
      })
    return () => { cancelled = true }
  }, [from, to])

  const dismiss = (article: WosArticle) => {
    const next = new Set(dismissed).add(articleKey(article))
    setDismissed(next)
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next])) } catch { /* only for this visit */ }
  }

  const years = from === to ? String(from) : `${from}–${to}`
  if (state.status === 'off') return null
  if (state.status === 'loading') return <p className="missing-card missing-quiet" role="status"><LoaderCircle className="wos-spin" aria-hidden="true" />{t("Looking for your {years} articles in Web of Science…", { years })}</p>
  if (state.status === 'error') return <p className="missing-card missing-quiet" role="status"><Search aria-hidden="true" />{t("Couldn't look for your articles in Web of Science: {message}", { message: t(state.message) })}</p>
  if (state.status === 'no-identifier') return <p className="missing-card missing-quiet"><Search aria-hidden="true" /><span>{t("Let PEA find your Web of Science articles: add your ResearcherID or ORCID iD in")} <Link to="/profile#identifiers" className="text-action">{t("My profile → Profiles and identifiers")}</Link></span></p>

  const missing = state.documents.filter(article => !dismissed.has(articleKey(article)) && !inForm(article, entries)
    && !(article.doi && onProfile.has(article.doi.toLowerCase())))
  if (missing.length === 0) return null
  const shown = expanded ? missing : missing.slice(0, SHOWN)

  return <section className="missing-card" aria-labelledby="missing-heading">
    <div className="missing-heading">
      <Search aria-hidden="true" />
      <div>
        <h2 id="missing-heading">{t(missing.length === 1 ? "{n} Web of Science article from {years} isn't in your form" : "{n} Web of Science articles from {years} aren't in your form", { n: missing.length, years })}</h2>
        <p>{t(locked ? "Found by the identifiers on your profile. Add the ones that count for this evaluation (use “Update submission” first)." : "Found by the identifiers on your profile. Add the ones that count for this evaluation.")}</p>
      </div>
    </div>
    <ul className="missing-list">
      {shown.map(article => <li key={articleKey(article)}>
        <div>
          <p>{article.title}</p>
          <small>{[article.source_title, article.year].filter(Boolean).join(', ')}{article.times_cited !== null && ` · ${t("cited {n}", { n: article.times_cited })}`}{article.doi && ` · ${article.doi}`}</small>
          {article.includes_you === false && <small className="missing-warn">{t("Your family name isn't among its authors.")}</small>}
        </div>
        <div className="missing-actions">
          {!locked && <Button variant="outline" size="sm" onClick={() => onAdd(article)}><Plus aria-hidden="true" />{t("Add")}</Button>}
          <Button variant="ghost" size="sm" aria-label={t("Not mine or doesn't count: hide {title}", { title: article.title ?? '' })} title={t("Not mine, or doesn't count: hide it")} onClick={() => dismiss(article)}><X aria-hidden="true" />{t("Not mine")}</Button>
        </div>
      </li>)}
    </ul>
    {missing.length > SHOWN && <button type="button" className="text-action missing-more" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      <ChevronDown aria-hidden="true" className={expanded ? 'missing-chevron-open' : undefined} />{expanded ? t("Show fewer") : t("Show all {n}", { n: missing.length })}
    </button>}
  </section>
}
