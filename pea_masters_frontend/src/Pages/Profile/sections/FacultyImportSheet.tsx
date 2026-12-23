import { useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { ExternalLink, LoaderCircle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { ApiError } from "@/lib/api"
import { fitted } from "@/lib/cv-import"
import { biographyHtml, doiIn, FACULTY_SITE, facultyPhotoPreview, findFacultyPage, matchCitation, type FacultyPage } from "@/lib/faculty-page"
import { amongAuthors } from "@/lib/family-name"
import { useLanguage } from "@/lib/language-context"
import { useStore } from "@/lib/store"
import { BIOGRAPHY_MAX_LENGTH, importFacultyPhoto, saveBiography, useIdentity, useMyProfile } from "@/lib/profile"
import { DoiNotFound, lookupDoi, outputKey, outputsApi, storeOutputs, useOutputs, type OutputDraft } from "@/lib/research-outputs"
import { saveResearch, saveTeaching, savedResearch, savedTeachingCourses, useProfileData } from "../profile-data"
import "./ResearchOutputs.css"

const AT_ONCE = 2 // Crossref asks for few requests at a time
const textOf = (html: string) => (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").trim()
type Lang = "ka" | "en"
const LANGS: Lang[] = ["ka", "en"]
const LANGUAGE_NAMES = { ka: "Georgian", en: "English" } as const

type Lookup = { drafts: OutputDraft[]; unmatched: string[]; failed: string[]; already: number; waiting: number }
type State =
  | { status: "finding" }
  | { status: "ask"; error?: string }
  | { status: "found"; page: FacultyPage; lookup: Lookup }

/**
 * "Import from faculty page": reads the person's page on faculty.iliauni.edu.ge and lets them choose what goes on their
 * profile. Only empty parts are offered (a biography, photo, interests or courses already there are kept); publications
 * are looked up by DOI, and ones already on the profile are skipped.
 */
export function FacultyImportSheet({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const t = useT()
  const { language } = useLanguage()
  const lang: Lang = language === "KA" ? "ka" : "en"
  const { profile } = useMyProfile()
  const { familyName } = useIdentity()
  const dataStatus = useProfileData()
  const research = useStore(savedResearch)
  const courses = useStore(savedTeachingCourses)
  const outputs = useOutputs()
  const [state, setState] = useState<State>({ status: "finding" })
  const [address, setAddress] = useState("")
  const [changed, setChanged] = useState<Set<string>>(new Set()) // what the person ticked or unticked
  const [adding, setAdding] = useState(false)
  const [failure, setFailure] = useState("")
  const run = useRef(0)

  const existingKeys = new Set(outputs.outputs.map(outputKey))
  const keysRef = useRef(existingKeys)
  keysRef.current = existingKeys

  async function lookUp(citations: string[], id: number) {
    const update = (change: (lookup: Lookup) => Partial<Lookup>) => {
      if (run.current === id) setState(current => (current.status === "found" ? { ...current, lookup: { ...current.lookup, ...change(current.lookup) } } : current))
    }
    const queue = [...citations]
    const one = async (citation: string) => {
      try {
        const doi = doiIn(citation) ?? (await matchCitation(citation)).doi
        if (run.current !== id) return
        if (!doi) { update(l => ({ unmatched: [...l.unmatched, citation] })); return }
        if (keysRef.current.has(`doi:${doi}`)) { update(l => ({ already: l.already + 1 })); return }
        const draft = fitted({ ...await lookupDoi(doi), source: "faculty" })
        if (!draft.title) { update(l => ({ unmatched: [...l.unmatched, citation] })); return }
        update(l => (l.drafts.some(d => d.doi === draft.doi) ? { already: l.already + 1 } : { drafts: [...l.drafts, draft] }))
      } catch (cause) {
        update(l => (cause instanceof DoiNotFound ? { unmatched: [...l.unmatched, citation] } : { failed: [...l.failed, citation] }))
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let next = queue.shift(); next && run.current === id; next = queue.shift()) {
        await one(next)
        update(l => ({ waiting: l.waiting - 1 }))
      }
    }))
  }

  async function find(url?: string) {
    const id = ++run.current
    setState({ status: "finding" })
    setChanged(new Set())
    setFailure("")
    try {
      const page = await findFacultyPage(url)
      if (run.current !== id) return
      setState({ status: "found", page, lookup: { drafts: [], unmatched: [], failed: [], already: 0, waiting: page.publications.length } })
      void lookUp(page.publications, id)
    } catch (cause) {
      if (run.current !== id) return
      const notFound = cause instanceof ApiError && cause.status === 404 && !url
      setState({ status: "ask", error: notFound ? undefined : cause instanceof ApiError ? t(cause.message) : t("Your faculty page couldn't be read. Try again.") })
    }
  }

  useEffect(() => {
    void find()
    const runs = run // a counter, not a DOM node: closing the sheet makes late answers stale
    return () => { runs.current++ }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the sheet opens
  }, [])

  const found = state.status === "found" ? state : null
  const page = found?.page
  const lookup = found?.lookup
  const ready = dataStatus === "ready" && outputs.status === "ready"

  // What can be added: only into empty parts of the profile
  const hasBio = (code: Lang) => Boolean(profile && textOf(profile.biography[code] ?? ""))
  const bios = page ? LANGS.filter(code => page.biography[code].length > 0).map(code => ({ code, ...biographyHtml(page.biography[code], BIOGRAPHY_MAX_LENGTH), filled: hasBio(code) })) : []
  const photo = page?.photo_url && profile && !profile.photo_url ? page.photo_url : null
  const interestLangs = page && research.interests.length === 0 ? LANGS.filter(code => page.interests[code].length > 0) : []
  const courseLangs = page && courses.length === 0 ? LANGS.filter(code => page.courses[code].length > 0) : []
  // One language of keywords to begin with: the interface's, or the only one there is
  const firstLang = (langs: Lang[]) => (langs.includes(lang) ? lang : langs[0])

  const ticked = (key: string, start: boolean) => start !== changed.has(key)
  const flip = (key: string) => setChanged(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next })
  const mine = (draft: OutputDraft) => amongAuthors(familyName, draft.authors)

  const chosenBios = bios.filter(b => !b.filled && b.html && ticked(`bio-${b.code}`, true))
  const chosenPhoto = photo && ticked("photo", true) ? photo : null
  const chosenInterests = interestLangs.filter(code => ticked(`interests-${code}`, code === firstLang(interestLangs)))
  const chosenCourses = courseLangs.filter(code => ticked(`courses-${code}`, code === firstLang(courseLangs)))
  const chosenDrafts = lookup?.drafts.filter(d => ticked(`doi-${d.doi}`, mine(d))) ?? []
  const count = chosenBios.length + (chosenPhoto ? 1 : 0) + (chosenInterests.length ? 1 : 0) + (chosenCourses.length ? 1 : 0) + chosenDrafts.length
  const nothingNew = page && !bios.some(b => !b.filled) && !photo && !interestLangs.length && !courseLangs.length && !lookup?.drafts.length && !lookup?.waiting

  async function add() {
    if (!page) return
    setAdding(true)
    setFailure("")
    const done: string[] = []
    try {
      if (chosenPhoto) { await importFacultyPhoto(chosenPhoto); done.push(t("photo")) }
      if (chosenBios.length) {
        await saveBiography(Object.fromEntries(chosenBios.map(b => [b.code, b.html])))
        done.push(t("biography"))
      }
      if (chosenInterests.length) {
        const interests = [...new Set(chosenInterests.flatMap(code => page.interests[code]))].slice(0, 30)
        await saveResearch({ ...savedResearch.get(), interests })
        done.push(t("research interests"))
      }
      if (chosenCourses.length) {
        await saveTeaching({ courses: [...new Set(chosenCourses.flatMap(code => page.courses[code]))].slice(0, 60) })
        done.push(t("courses"))
      }
      let added = 0
      if (chosenDrafts.length) {
        const result = await outputsApi.import(chosenDrafts)
        storeOutputs(result.added)
        added = result.added.length
      }
      onDone([
        done.length > 0 && t("Added from your faculty page: {parts}.", { parts: done.join(", ") }),
        added > 0 && t(added === 1 ? "{n} output was added to your profile." : "{n} outputs were added to your profile.", { n: added }),
      ].filter(Boolean).join(" "))
    } catch (cause) {
      setFailure(cause instanceof ApiError ? t(cause.message) : t("They couldn't be added. Try again."))
      setAdding(false)
    }
  }

  const position = page ? page.position[lang] ?? page.position.ka ?? page.position.en : null

  return (
    <Sheet open onOpenChange={open => { if (!open) onClose() }}>
      <SheetContent className="form-sheet" showCloseButton={false}>
        <div className="form-sheet-header">
          <div>
            <SheetTitle>{t("Import from faculty page")}</SheetTitle>
            <SheetDescription>{t("Reads your page on {site}. You choose what to add; only empty parts of your profile are filled, and nothing you entered is replaced.", { site: FACULTY_SITE })}</SheetDescription>
          </div>
          <SheetClose render={<Button variant="outline" size="icon" className="icon-button" aria-label={t("Close")} />}><X /></SheetClose>
        </div>
        <div className="form-sheet-body outputs-import-body">
          {failure && <p className="form-error-summary" role="alert">{failure}</p>}
          {(state.status === "finding" || (found && !ready)) && <p className="outputs-import-status" role="status"><LoaderCircle className="wos-spin" aria-hidden="true" />{t("Looking for your page…")}</p>}

          {state.status === "ask" && (
            <form className="outputs-import-status" onSubmit={event => { event.preventDefault(); if (address.trim()) void find(address.trim()) }}>
              <p>{state.error ?? t("No page with your email was found on {site}. Paste the address of your page, for example https://{site}/sas_faculty/your-name/", { site: FACULTY_SITE })}</p>
              <label className="form-label" htmlFor="faculty-address">{t("Address of your faculty page")}</label>
              <input id="faculty-address" className="form-control" type="url" inputMode="url" value={address} onChange={event => setAddress(event.target.value)} placeholder={`https://${FACULTY_SITE}/…`} />
              <div><Button type="submit" variant="outline" className="dashboard-button" disabled={!address.trim()}>{t("Read this page")}</Button></div>
            </form>
          )}

          {page && lookup && ready && <>
            <p className="outputs-import-status">
              <span>{t("Your page:")}{" "}
                {LANGS.filter(code => page.urls[code]).map((code, index) => (
                  <span key={code}>{index > 0 && " · "}<a className="text-action" href={page.urls[code]!} target="_blank" rel="noopener noreferrer">{t(LANGUAGE_NAMES[code])}<ExternalLink aria-hidden="true" className="inline-icon" /></a></span>
                ))}
              </span>
              {position && <small>{t("Position on the page: {position}. Your position in PEA is set by your organization's Admin.", { position })}</small>}
            </p>
            {nothingNew && <p className="outputs-import-status" role="status">{t("Everything on your faculty page is already on your profile.")}</p>}

            {photo && (
              <fieldset className="outputs-import-group"><legend>{t("Photo")}</legend>
                <label className="outputs-import-item">
                  <input type="checkbox" checked={ticked("photo", true)} onChange={() => flip("photo")} />
                  <img src={facultyPhotoPreview(photo)} alt="" className="faculty-import-photo" />
                  <span><span className="outputs-import-title">{t("Use the photo from your faculty page")}</span><small>{t("It's cropped to a square, like an uploaded photo.")}</small></span>
                </label>
              </fieldset>
            )}

            {bios.length > 0 && (
              <fieldset className="outputs-import-group"><legend>{t("Biography")}</legend>
                <ul className="outputs-import-list">
                  {bios.map(b => (
                    <li key={b.code}><label className={`outputs-import-item${b.filled ? " done" : ""}`}>
                      <input type="checkbox" disabled={b.filled} checked={!b.filled && ticked(`bio-${b.code}`, true)} onChange={() => flip(`bio-${b.code}`)} />
                      <span>
                        <span className="outputs-import-title">{t(LANGUAGE_NAMES[b.code])}</span>
                        <small className="faculty-import-preview">{page.biography[b.code].join(" ")}</small>
                        {b.filled && <small>{t("Your profile already has a biography in this language; it's kept.")}</small>}
                        {!b.filled && b.shortened && <small className="outputs-import-warn">{t("Longer than {n} characters: the last paragraphs are left out.", { n: BIOGRAPHY_MAX_LENGTH })}</small>}
                      </span>
                    </label></li>
                  ))}
                </ul>
              </fieldset>
            )}

            {interestLangs.length > 0 && (
              <fieldset className="outputs-import-group"><legend>{t("Research interests")}</legend>
                <ul className="outputs-import-list">
                  {interestLangs.map(code => (
                    <li key={code}><label className="outputs-import-item">
                      <input type="checkbox" checked={ticked(`interests-${code}`, code === firstLang(interestLangs))} onChange={() => flip(`interests-${code}`)} />
                      <span><span className="outputs-import-title">{page.interests[code].join(" · ")}</span><small>{t(LANGUAGE_NAMES[code])}</small></span>
                    </label></li>
                  ))}
                </ul>
              </fieldset>
            )}

            {courseLangs.length > 0 && (
              <fieldset className="outputs-import-group"><legend>{t("Courses")}</legend>
                <ul className="outputs-import-list">
                  {courseLangs.map(code => (
                    <li key={code}><label className="outputs-import-item">
                      <input type="checkbox" checked={ticked(`courses-${code}`, code === firstLang(courseLangs))} onChange={() => flip(`courses-${code}`)} />
                      <span><span className="outputs-import-title">{page.courses[code].join(" · ")}</span><small>{t("{language} · the courses listed as current on your page", { language: t(LANGUAGE_NAMES[code]) })}</small></span>
                    </label></li>
                  ))}
                </ul>
              </fieldset>
            )}

            {page.publications.length > 0 && (
              <fieldset className="outputs-import-group"><legend>{t("Research outputs")}</legend>
                <p className="outputs-import-status" role="status">
                  {lookup.waiting > 0 && <LoaderCircle className="wos-spin" aria-hidden="true" />}
                  <span>{t(page.publications.length === 1 ? "{n} publication on your page." : "{n} publications on your page.", { n: page.publications.length })}
                    {lookup.already > 0 && ` ${t(lookup.already === 1 ? "{n} is already on your profile." : "{n} are already on your profile.", { n: lookup.already })}`}
                    {lookup.waiting > 0 && ` ${t("Looking up {n} more…", { n: lookup.waiting })}`}</span>
                </p>
                {lookup.drafts.length > 0 && <ul className="outputs-import-list">
                  {lookup.drafts.map(draft => (
                    <li key={draft.doi}><label className="outputs-import-item">
                      <input type="checkbox" checked={ticked(`doi-${draft.doi}`, mine(draft))} onChange={() => flip(`doi-${draft.doi}`)} />
                      <span>
                        <span className="outputs-import-title">{draft.title}</span>
                        <small>{[t(draft.subtype), draft.venue, draft.year, draft.doi].filter(Boolean).join(" · ")}</small>
                        {!mine(draft) && <small className="outputs-import-warn">{t("Your family name isn't among the authors. Tick it only if it's yours.")}</small>}
                      </span>
                    </label></li>
                  ))}
                </ul>}
                {lookup.unmatched.length > 0 && lookup.waiting === 0 && (
                  <details className="outputs-import-status">
                    <summary>{t(lookup.unmatched.length === 1 ? "{n} couldn't be matched to a DOI: add it by hand under Research outputs." : "{n} couldn't be matched to a DOI: add them by hand under Research outputs.", { n: lookup.unmatched.length })}</summary>
                    <ul className="faculty-import-unmatched">{lookup.unmatched.map(text => <li key={text}>{text}</li>)}</ul>
                  </details>
                )}
                {lookup.failed.length > 0 && lookup.waiting === 0 && (
                  <div className="outputs-import-status" role="alert">
                    <p>{t("{n} couldn't be looked up right now.", { n: lookup.failed.length })}</p>
                    <button type="button" className="text-action" onClick={() => { const id = run.current; const failed = lookup.failed; setState(current => (current.status === "found" ? { ...current, lookup: { ...current.lookup, failed: [], waiting: failed.length } } : current)); void lookUp(failed, id) }}>{t("Try them again")}</button>
                  </div>
                )}
              </fieldset>
            )}
            {page.publication_files.length > 0 && (
              <p className="outputs-import-status">{t("Your page also links to a file with more publications:")}{" "}
                {page.publication_files.map(file => <a key={file} className="text-action" href={file} target="_blank" rel="noopener noreferrer">{file.split("/").pop()}</a>)}
                {" "}{t("Download it and use “Import from your CV”.")}
              </p>
            )}
          </>}
        </div>
        <div className="form-sheet-footer">
          <Button variant="outline" className="dashboard-button" onClick={onClose}>{t("Cancel")}</Button>
          <Button className="dashboard-button" disabled={count === 0 || adding || Boolean(lookup?.waiting)} onClick={() => void add()}>
            {adding ? t("Adding…") : count ? t("Add {n} to my profile", { n: count }) : t("Add")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
