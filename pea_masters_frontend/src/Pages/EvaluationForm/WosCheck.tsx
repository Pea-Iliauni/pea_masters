import { useT, type T } from "@/lib/i18n"
import { AlertTriangle, BookOpen, CheckCircle2, ExternalLink, Loader2, SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { citationOf, crossrefCitation, crossrefType } from '@/lib/wos'
import type { DoiCheck } from './doi-check'
import type { WosCheck } from './evaluation-model'

const cited = (t: T, count: number | null | undefined) => count === null || count === undefined ? '' : ` · ${t(count === 1 ? "cited {n} time" : "cited {n} times", { n: count.toLocaleString('en-GB') })}`

/** Under the DOI field of the entry dialog */
export function WosPanel({ doi, checking, check, error, familyName, onUseCitation }: {
  doi: string | null; checking: boolean; check?: DoiCheck; error?: string; familyName: string
  /** Offered when the description is still empty */
  onUseCitation?: (citation: string) => void
}) {
  const t = useT()
  if (!doi) return null
  if (checking) return <p className="wos-panel wos-checking" role="status"><Loader2 aria-hidden="true" className="wos-spin" />{t("Checking {doi}…", { doi })}</p>
  if (error) return <p className="wos-panel wos-error" role="status"><AlertTriangle aria-hidden="true" />{t("{error} You can still save the entry.", { error: t(error) })}</p>
  if (!check) return null
  const { article, work, journal } = check

  if (article.found) return <div className="wos-panel wos-found" role="status">
    <CheckCircle2 aria-hidden="true" />
    <div>
      <p>{t("Indexed in Web of Science")}</p>
      <small><cite>{article.title}</cite></small>
      <small>{[article.source_title, article.year].filter(Boolean).join(', ')}{cited(t, article.times_cited)}</small>
      {article.includes_you === false && <small className="wos-warning"><AlertTriangle aria-hidden="true" />{familyName ? t(article.author_count === 1 ? "{name} isn't among the {n} author. Check that this DOI is for your article." : "{name} isn't among the {n} authors. Check that this DOI is for your article.", { name: familyName, n: article.author_count ?? '' }) : t("You aren't among the authors. Check that this DOI is for your article.")}</small>}
      <div className="wos-actions">
        {onUseCitation && <Button type="button" variant="outline" size="sm" onClick={() => onUseCitation(citationOf(article))}>{t("Use this citation")}</Button>}
        {article.record_url && <a href={article.record_url} target="_blank" rel="noopener noreferrer">{t("View in Web of Science")}<ExternalLink aria-hidden="true" /></a>}
      </div>
    </div>
  </div>

  // Not in Web of Science, and not registered anywhere: almost certainly a typo
  if (work && !work.found) return <div className="wos-panel wos-unknown" role="status">
    <SearchX aria-hidden="true" />
    <div><p>{t("This DOI isn't registered")}</p><small>{t("It's in neither Web of Science nor Crossref, the DOI registry. Check it for typos.")}</small></div>
  </div>

  return <div className="wos-panel wos-missing" role="status">
    {work?.found ? <BookOpen aria-hidden="true" /> : <SearchX aria-hidden="true" />}
    <div>
      <p>{t("Not found in Web of Science")}</p>
      {work?.found ? <>
        <small>{t("Registered DOI · {type}:", { type: t(crossrefType(work.type)) })} <cite>{work.title}</cite>{[work.container_title, work.year].filter(Boolean).length ? ` · ${[work.container_title, work.year].filter(Boolean).join(', ')}` : ''}</small>
        {journal?.found && <small className="wos-good">{t("The journal {name} is in Web of Science's journal list, so the article may be indexed in a few weeks. Attach proof of publication meanwhile.", { name: journal.iso_title ?? journal.name ?? '' })}</small>}
        {journal && !journal.found && <small>{t("The journal isn't in Web of Science's journal list. If it's indexed in Scopus, attach proof of indexing.")}</small>}
        {journal === null && <small>{t("Books and chapters aren't in Web of Science's journal list. Attach the title page or proof of publication.")}</small>}
      </> : <small>{t("Check the DOI for typos. If the journal is indexed in Scopus instead, attach proof of indexing. Newly published articles can take a few weeks to appear.")}</small>}
      <div className="wos-actions">
        {work?.found && onUseCitation && <Button type="button" variant="outline" size="sm" onClick={() => onUseCitation(crossrefCitation(work))}>{t("Use this citation")}</Button>}
        {journal?.found && journal.jcr_url && <a href={journal.jcr_url} target="_blank" rel="noopener noreferrer">{t("Journal in JCR")}<ExternalLink aria-hidden="true" /></a>}
        <a href={`https://doi.org/${article.doi}`} target="_blank" rel="noopener noreferrer">{t("Open DOI")}<ExternalLink aria-hidden="true" /></a>
      </div>
    </div>
  </div>
}

/** Next to an entry in the list */
export function WosBadge({ check }: { check: WosCheck }) {
  const t = useT()
  if (!check.found) {
    if (check.registered === false) return <span className="wos-badge wos-badge-bad" title={t("DOI {doi} isn't registered: check it for typos", { doi: check.doi })}>{t("DOI not registered")}</span>
    if (check.journalInWos) return <span className="wos-badge wos-badge-missing" title={t("{journal} is in Web of Science; the article isn't indexed yet", { journal: check.journal ?? t("The journal") })}>{t("Not in WoS yet · journal indexed")}</span>
    return <span className="wos-badge wos-badge-missing" title={t("DOI {doi} wasn't found in Web of Science", { doi: check.doi })}>{t("Not in WoS")}</span>
  }
  const label = `WoS ✓${cited(t, check.timesCited)}`
  const title = `${t("Indexed in Web of Science")}${check.source ? `: ${check.source}${check.year ? `, ${check.year}` : ''}` : ''}${check.includesYou === false ? `. ${t("You aren't listed as an author")}` : ''}`
  return check.recordUrl
    ? <a className={`wos-badge${check.includesYou === false ? ' wos-badge-warn' : ''}`} href={check.recordUrl} target="_blank" rel="noopener noreferrer" title={title}>{label}{check.includesYou === false && ` · ${t("not your name?")}`}</a>
    : <span className="wos-badge" title={title}>{label}</span>
}
