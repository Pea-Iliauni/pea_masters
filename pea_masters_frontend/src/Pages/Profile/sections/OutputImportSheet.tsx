import { msg, useT, type T } from "@/lib/i18n"
import { useEffect, useState } from "react"
import { Link } from "react-router"
import { LoaderCircle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { ApiError } from "@/lib/api"
import { useIdentity } from "@/lib/profile"
import { fromOrcid, fromWos, OUTPUT_KINDS, outputKey, type OutputDraft } from "@/lib/research-outputs"
import { fetchMyDocuments, fetchOrcidWorks, shortAuthor } from "@/lib/wos"

export type ImportSource = "wos" | "orcid"

type Item = { key: string; draft: OutputDraft; cited?: number | null; warning?: string }
/** The summary is a text and what's filled into it, translated when it's shown */
type Loaded = { summary: Parameters<T>; note?: string; items: Item[] }
type State = { status: "loading" } | { status: "error"; message: string; missing: boolean } | { status: "ready"; loaded: Loaded }

const SOURCES: Record<ImportSource, { title: string; description: string; searching: string; missingCode: string; missingText: string; failed: string }> = {
  wos: {
    title: msg("Import from Web of Science"),
    description: msg("Your documents in Web of Science, found by the ResearcherID and ORCID iD on your profile. Pick the ones to add."),
    searching: msg("Searching Web of Science…"), missingCode: "no_researcher_id",
    missingText: msg("Add one under Profiles and identifiers above"), failed: msg("Web of Science couldn't be reached. Try again later."),
  },
  orcid: {
    title: msg("Import from ORCID"),
    description: msg("The public works on your ORCID record: publications, datasets and software. ORCID doesn't list co-authors here, so check the authors of each one after adding."),
    searching: msg("Reading your ORCID record…"), missingCode: "no_orcid",
    missingText: msg("Connect your ORCID iD under Profiles and identifiers above"), failed: msg("ORCID couldn't be reached. Try again later."),
  },
}

/** Lists the researcher's outputs in Web of Science or on ORCID; they pick which to add to their profile. */
export function OutputImportSheet({ source, onClose, existingKeys, onImport }: {
  source: ImportSource; onClose: () => void; existingKeys: Set<string>; onImport: (drafts: OutputDraft[]) => Promise<void>
}) {
  const t = useT()
  const text = SOURCES[source]
  const person = useIdentity()
  const ownAuthor = person.fullName ? shortAuthor(`${person.familyName}, ${person.fullName.split(/\s+/).slice(0, -1).join(" ")}`) : ""
  const [state, setState] = useState<State>({ status: "loading" })
  // Everything not on the profile yet starts ticked; this holds what the researcher unticked
  const [unticked, setUnticked] = useState<Set<string>>(new Set())
  const [adding, setAdding] = useState(false)
  const [failure, setFailure] = useState("")

  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<Loaded> => {
      if (source === "wos") {
        const result = await fetchMyDocuments()
        const ids = [result.researcher_id, result.orcid].filter(Boolean).join(" / ")
        return {
          summary: result.documents.length === 0 ? [msg("Web of Science has no documents for {ids}."), { ids }]
            : result.total > result.documents.length ? [msg("{n} documents for {ids} (showing the newest {shown})."), { n: result.total, ids, shown: result.documents.length }]
            : [msg(result.total === 1 ? "{n} document for {ids}." : "{n} documents for {ids}."), { n: result.total, ids }],
          items: result.documents.map(article => {
            const draft = fromWos(article)
            return {
              key: outputKey(draft), draft, cited: article.times_cited,
              warning: article.includes_you === false ? msg("Your family name isn't among the authors. Check this is yours.") : undefined,
            }
          }),
        }
      }
      const result = await fetchOrcidWorks()
      return {
        summary: result.works.length === 0 ? [msg("Your ORCID record {orcid} has no public works."), { orcid: result.orcid }]
          : [msg(result.works.length === 1 ? "{n} public work on ORCID record {orcid}." : "{n} public works on ORCID record {orcid}."), { n: result.works.length, orcid: result.orcid }],
        note: result.verified || result.works.length === 0 ? undefined : msg("This iD isn't verified yet: connect it to prove it's yours."),
        items: result.works.map(work => { const draft = fromOrcid(work, ownAuthor); return { key: outputKey(draft), draft } }),
      }
    }
    load()
      .then(loaded => { if (!cancelled) setState({ status: "ready", loaded }) })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ status: "error", message: cause instanceof ApiError ? cause.message : text.failed, missing: cause instanceof ApiError && cause.code === text.missingCode })
      })
    return () => { cancelled = true }
  }, [source, ownAuthor, text])

  const items = state.status === "ready" ? state.loaded.items : []
  const selected = items.filter(item => !unticked.has(item.key) && !existingKeys.has(item.key))
  const toggle = (key: string) => setUnticked(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next })

  async function add() {
    setAdding(true)
    setFailure("")
    try {
      await onImport(selected.map(item => item.draft))
    } catch (cause) {
      setFailure(cause instanceof ApiError ? t(cause.message) : t("They couldn't be added. Try again."))
      setAdding(false)
    }
  }

  return (
    <Sheet open onOpenChange={open => { if (!open) onClose() }}>
      <SheetContent className="form-sheet" showCloseButton={false}>
        <div className="form-sheet-header">
          <div>
            <SheetTitle>{t(text.title)}</SheetTitle>
            <SheetDescription>{t(text.description)}</SheetDescription>
          </div>
          <SheetClose render={<Button variant="outline" size="icon" className="icon-button" aria-label={t("Close")} />}><X /></SheetClose>
        </div>
        <div className="form-sheet-body outputs-import-body">
          {failure && <p className="form-error-summary" role="alert">{failure}</p>}
          {state.status === "loading" && <p className="outputs-import-status" role="status"><LoaderCircle className="wos-spin" aria-hidden="true" />{t(text.searching)}</p>}
          {state.status === "error" && <div className="outputs-import-status" role="alert">
            <p>{t(state.message)}</p>
            {state.missing && <Link to="/profile#identifiers" className="text-action" onClick={onClose}>{t(text.missingText)}</Link>}
          </div>}
          {state.status === "ready" && <>
            <p className="outputs-import-status" role="status">{t(...state.loaded.summary)}{state.loaded.note && ` ${t(state.loaded.note)}`}</p>
            {items.length > 0 && <ul className="outputs-import-list">
              {items.map(({ key, draft, cited, warning }) => {
                const already = existingKeys.has(key)
                return (
                  <li key={key}>
                    <label className={already ? "outputs-import-item done" : "outputs-import-item"}>
                      <input type="checkbox" checked={already || !unticked.has(key)} disabled={already} onChange={() => toggle(key)} />
                      <span>
                        <span className="outputs-import-title">{draft.title}</span>
                        <small>{[t(draft.kind === "publication" ? draft.subtype : OUTPUT_KINDS[draft.kind].label), draft.venue, draft.year, cited !== null && cited !== undefined && t("cited {n}", { n: cited }), already && t("already on your profile")].filter(Boolean).join(" · ")}</small>
                        {warning && <small className="outputs-import-warn">{t(warning)}</small>}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>}
          </>}
        </div>
        <div className="form-sheet-footer">
          <Button variant="outline" className="dashboard-button" onClick={onClose}>{t("Cancel")}</Button>
          <Button className="dashboard-button" disabled={selected.length === 0 || adding} onClick={() => void add()}>
            {adding ? t("Adding…") : selected.length ? t("Add {n} to my profile", { n: selected.length }) : t("Add")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
