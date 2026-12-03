import { useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { FileUp, LoaderCircle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { ApiError } from "@/lib/api"
import { readCvFile } from "@/lib/cv-file"
import { findDois, findIdentifiers, fitted, type FoundDoi } from "@/lib/cv-import"
import { amongAuthors } from "@/lib/family-name"
import { saveIdentifiers, useIdentity, useMyProfile, type Identifiers } from "@/lib/profile"
import { DoiNotFound, lookupDoi, OUTPUT_KINDS, type OutputDraft } from "@/lib/research-outputs"
import { PROFILE_DEFS } from "@/Pages/CvBuilder/identifiers"
import { SERVER_IDENTIFIERS } from "./server-identifiers"

const MAX_DOIS = 300
const AT_ONCE = 2 // Crossref asks for few requests at a time

type Found = {
  ids: Partial<Identifiers>; already: number; tooMany: number
  drafts: OutputDraft[]; missing: string[]; failed: FoundDoi[]; waiting: number; dois: number
}
type State = { status: "choose"; error?: string } | { status: "reading" } | { status: "found"; name: string; found: Found }

/**
 * Reads a CV (PDF or Word) in this browser, looks its DOIs up, and lets the person choose what goes on their profile. Nothing
 * is added on its own, and the file isn't uploaded.
 */
export function CvImportSheet({ existingKeys, onImport, onClose }: {
  existingKeys: Set<string>; onImport: (drafts: OutputDraft[], identifiers: number) => Promise<void>; onClose: () => void
}) {
  const t = useT()
  const { familyName } = useIdentity()
  const { profile } = useMyProfile()
  const [state, setState] = useState<State>({ status: "choose" })
  // What the person changed from how it started
  const [changed, setChanged] = useState<Set<string>>(new Set())
  const [adding, setAdding] = useState(false)
  const [failure, setFailure] = useState("")
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  /** Looks these up, a few at a time, showing each as it's found */
  async function lookUp(dois: FoundDoi[], signal: AbortSignal) {
    const update = (change: (found: Found) => Partial<Found>) => {
      if (!signal.aborted) setState(current => (current.status === "found" ? { ...current, found: { ...current.found, ...change(current.found) } } : current))
    }
    const queue = [...dois]
    const one = async (found: FoundDoi) => {
      for (const doi of [found.doi, found.other]) {
        if (!doi) continue
        if (existingKeys.has(`doi:${doi}`)) { update(f => ({ already: f.already + 1 })); return }
        try {
          const draft = fitted({ ...await lookupDoi(doi, signal), source: "cv" })
          if (!draft.title) continue
          update(f => (f.drafts.some(d => d.doi === draft.doi) ? {} : { drafts: [...f.drafts, draft] }))
          return
        } catch (cause) {
          if (signal.aborted) return
          if (!(cause instanceof DoiNotFound)) { update(f => ({ failed: [...f.failed, found] })); return }
        }
      }
      update(f => ({ missing: [...f.missing, found.doi] }))
    }
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let next = queue.shift(); next && !signal.aborted; next = queue.shift()) {
        await one(next)
        update(f => ({ waiting: f.waiting - 1 }))
      }
    }))
  }

  async function read(file: File | undefined) {
    if (!file) return
    stop.current?.abort()
    const control = stop.current = new AbortController()
    setState({ status: "reading" })
    setChanged(new Set())
    setFailure("")
    try {
      const text = await readCvFile(file, control.signal)
      if (control.signal.aborted) return
      if (!text.lines.some(line => /\p{L}{3}/u.test(line))) {
        setState({ status: "choose", error: t(text.kind === "pdf" ? "This PDF has no text in it: it's probably a scan (a picture). Save your CV as a PDF from Word or Google Docs and try again." : "This Word file has no text in it: it's probably a scan (a picture). Save your CV as a PDF from Word or Google Docs and try again.") })
        return
      }
      const all = findDois(text)
      const fresh = all.filter(f => !existingKeys.has(`doi:${f.doi}`))
      const dois = fresh.slice(0, MAX_DOIS)
      setState({ status: "found", name: file.name, found: {
        ids: findIdentifiers(text), already: all.length - fresh.length, tooMany: fresh.length - dois.length,
        drafts: [], missing: [], failed: [], waiting: dois.length, dois: all.length,
      } })
      await lookUp(dois, control.signal)
    } catch (cause) {
      if (!control.signal.aborted) setState({ status: "choose", error: (cause as Error).message })
    }
  }

  const found = state.status === "found" ? state.found : null
  const identifiers = SERVER_IDENTIFIERS.flatMap(({ key, server }) => {
    const value = found?.ids[server]
    return value && profile && !profile.identifiers[server] ? [{ server, value, label: PROFILE_DEFS.find(def => def.key === key)!.label }] : []
  })
  const notMine = (draft: OutputDraft) => !amongAuthors(familyName, draft.authors)
  // Ticked to begin with, except what may be someone else's
  const ticked = (key: string, start: boolean) => start !== changed.has(key)
  const chosen = found?.drafts.filter(d => ticked(d.doi, !notMine(d))) ?? []
  const chosenIds = identifiers.filter(i => ticked(i.server, true))
  const count = chosen.length + chosenIds.length
  const flip = (key: string) => setChanged(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next })

  function again() {
    if (!found || !stop.current) return
    const failed = found.failed
    setState(current => (current.status === "found" ? { ...current, found: { ...current.found, failed: [], waiting: failed.length } } : current))
    void lookUp(failed, stop.current.signal)
  }

  async function add() {
    setAdding(true)
    setFailure("")
    try {
      if (chosenIds.length) await saveIdentifiers(Object.fromEntries(chosenIds.map(i => [i.server, i.value])))
      await onImport(chosen, chosenIds.length)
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
            <SheetTitle>{t("Import from your CV")}</SheetTitle>
            <SheetDescription>{t("Finds the DOIs in your CV, and your ResearcherID and Scopus Author ID. You choose what to add. The file is read on this computer and isn't uploaded; only the DOIs are looked up.")}</SheetDescription>
          </div>
          <SheetClose render={<Button variant="outline" size="icon" className="icon-button" aria-label={t("Close")} />}><X /></SheetClose>
        </div>
        <div className="form-sheet-body outputs-import-body">
          {failure && <p className="form-error-summary" role="alert">{failure}</p>}
          {state.status === "choose" && <>
            <label className="outputs-dropzone">
              <FileUp aria-hidden="true" />
              <span className="outputs-dropzone-title">{t("Choose your CV (PDF or Word)")}</span>
              <span className="outputs-dropzone-hint">{t("Up to 15 MB")}</span>
              <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" onChange={event => { void read(event.target.files?.[0]); event.target.value = "" }} />
            </label>
            {state.error && <p className="field-error" role="alert">{t(state.error)}</p>}
          </>}
          {state.status === "reading" && <p className="outputs-import-status" role="status"><LoaderCircle className="wos-spin" aria-hidden="true" />{t("Reading your CV…")}</p>}
          {found && state.status === "found" && <>
            <p className="outputs-import-status" role="status">
              {found.waiting > 0 && <LoaderCircle className="wos-spin" aria-hidden="true" />}
              <span>{state.name}: {found.dois === 0 ? t("no DOIs in it. Publications listed without a DOI can't be found this way: try Web of Science, ORCID or BibTeX.")
                : found.already ? t(found.dois === 1 ? "{n} DOI in it, {already} already on your profile." : "{n} DOIs in it, {already} already on your profile.", { n: found.dois, already: found.already })
                  : t(found.dois === 1 ? "{n} DOI in it." : "{n} DOIs in it.", { n: found.dois })}
                {found.waiting > 0 && ` ${t("Looking up {n} more…", { n: found.waiting })}`}
                {found.tooMany > 0 && ` ${t("Only the first {n} are looked up: add these, then import again for the rest.", { n: MAX_DOIS })}`}</span>
            </p>
            {identifiers.length > 0 && <fieldset className="outputs-import-group"><legend>{t("Research identifiers")}</legend><ul className="outputs-import-list">
              {identifiers.map(i => (
                <li key={i.server}><label className="outputs-import-item">
                  <input type="checkbox" checked={ticked(i.server, true)} onChange={() => flip(i.server)} />
                  <span><span className="outputs-import-title">{i.value}</span><small>{t(i.label)}</small></span>
                </label></li>
              ))}
            </ul></fieldset>}
            {found.drafts.length > 0 && <fieldset className="outputs-import-group"><legend>{t("Research outputs")}</legend><ul className="outputs-import-list">
              {found.drafts.map(draft => (
                <li key={draft.doi}><label className="outputs-import-item">
                  <input type="checkbox" checked={ticked(draft.doi, !notMine(draft))} onChange={() => flip(draft.doi)} />
                  <span>
                    <span className="outputs-import-title">{draft.title}</span>
                    <small>{[t(draft.kind === "publication" ? draft.subtype : OUTPUT_KINDS[draft.kind].label), draft.venue, draft.year, draft.doi].filter(Boolean).join(" · ")}</small>
                    {notMine(draft) && <small className="outputs-import-warn">{t("Your family name isn't among the authors. Tick it only if it's yours.")}</small>}
                  </span>
                </label></li>
              ))}
            </ul></fieldset>}
            {found.missing.length > 0 && <div className="outputs-import-status"><p>{t("Not registered anywhere, so check them for typos: {dois}", { dois: found.missing.join(", ") })}</p></div>}
            {found.failed.length > 0 && <div className="outputs-import-status" role="alert">
              <p>{t("{n} couldn't be looked up right now.", { n: found.failed.length })}</p>
              {found.waiting === 0 && <button type="button" className="text-action" onClick={again}>{t("Try them again")}</button>}
            </div>}
            {found.waiting === 0 && <button type="button" className="text-action" onClick={() => setState({ status: "choose" })}>{t("Choose another file")}</button>}
          </>}
        </div>
        <div className="form-sheet-footer">
          <Button variant="outline" className="dashboard-button" onClick={onClose}>{t("Cancel")}</Button>
          <Button className="dashboard-button" disabled={count === 0 || adding || Boolean(found?.waiting)} onClick={() => void add()}>
            {adding ? t("Adding…") : count ? t("Add {n} to my profile", { n: count }) : t("Add")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
