/**
 * The report being made on the Statistics page. It starts empty, so anything can be added at once; it's only named when
 * it's saved. Every change can be undone. Changing someone else's published report makes it a copy of one's own.
 */
import { useRef, useState } from "react"
import { emptyPage, freePlace, type Bookmark, type Colour, type Definition, type Filter, type Measure, type Page, type Visual } from "@/lib/report-model"
import type { Report } from "@/lib/reports"

export type Doc = { name: string; pages: Page[]; filters: Filter[]; measures: Measure[]; bookmarks: Bookmark[]; language: "en" | "ka"; colour: Colour | null }
/** What the page's own choices are; kept with the report */
export type SetFields = Pick<Definition, "period_id" | "form_ref" | "include" | "level" | "unit_id" | "person_id">

export const MAX_VISUALS = 20
const empty = (): Doc => ({ name: "", pages: [emptyPage("Page 1")], filters: [], measures: [], bookmarks: [], language: "en", colour: null })
const docOf = (report: Report): Doc => {
  const { pages, filters, measures, bookmarks, language, colour } = report.definition
  return { name: report.name, pages, filters, measures, bookmarks, language, colour }
}
const fieldsOf = (d: SetFields): SetFields => ({ period_id: d.period_id, form_ref: d.form_ref, include: d.include, level: d.level, unit_id: d.unit_id ?? null, person_id: d.person_id ?? null })

export function useReportDraft() {
  const [history, setHistory] = useState(() => ({ past: [] as Doc[], now: empty(), future: [] as Doc[] }))
  const [report, setReport] = useState<Report | null>(null)
  const [clean, setClean] = useState("")
  const [pageId, setPageId] = useState("")
  const [opened, setOpened] = useState(0) // counts the reports opened (saving one doesn't open another)
  const [editing, setEditing] = useState(true)
  const typing = useRef("") // the box being typed in: typing in one box is one step to undo
  const doc = history.now
  const page = doc.pages.find(p => p.id === pageId) ?? doc.pages[0]
  const visuals = doc.pages.flatMap(p => p.visuals)

  const start = (next: Doc, from: Report | null, edit: boolean) => {
    typing.current = ""
    setHistory({ past: [], now: next, future: [] })
    setOpened(n => n + 1)
    setReport(from)
    setClean(from ? JSON.stringify(next) : "")
    setPageId(next.pages[0].id)
    setEditing(edit)
  }
  const change = (next: Partial<Doc>, box = "") => {
    const same = box !== "" && box === typing.current
    typing.current = box
    const theirs = report && !report.mine
    const now = { ...doc, ...(theirs ? { name: `Copy of ${doc.name}`.slice(0, 120) } : {}), ...next }
    setHistory(h => ({ past: same ? h.past : [...h.past.slice(-49), h.now], now, future: [] }))
    if (theirs) {
      setReport(null)
      setClean("")
      setEditing(true)
    }
  }
  return {
    doc, page, report, editing, visuals, opened,
    setPageId, setEditing, change,
    full: page.visuals.length >= MAX_VISUALS,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    undo: () => { typing.current = ""; setHistory(h => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h)) },
    redo: () => { typing.current = ""; setHistory(h => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h)) },
    changePage: (next: Partial<Page>, box = "") => change({ pages: doc.pages.map(p => (p.id === page.id ? { ...p, ...next } : p)) }, box),
    /** Puts visuals on the page being looked at, each in the first free place */
    add: (made: Visual[]) => {
      const all = [...page.visuals]
      for (const v of made.slice(0, MAX_VISUALS - all.length)) all.push({ ...v, ...freePlace(all, v.width, v.height) })
      change({ pages: doc.pages.map(p => (p.id === page.id ? { ...p, visuals: all } : p)) })
    },
    open: (from: Report) => start(docOf(from), from, false),
    fresh: (next: Partial<Doc> = {}) => start({ ...empty(), ...next }, null, true),
    /** Their own copy of a report, not saved yet */
    copy: () => start({ ...doc, name: `Copy of ${doc.name}`.slice(0, 120) }, null, true),
    saved: (from: Report) => { setReport(from); setClean(JSON.stringify(doc)) },
    published: (from: Report) => setReport(from),
    dirty: (fields: SetFields) => report
      ? report.mine && (JSON.stringify(doc) !== clean || JSON.stringify(fieldsOf(fields)) !== JSON.stringify(fieldsOf(report.definition)))
      : visuals.length > 0,
  }
}

export type ReportDraft = ReturnType<typeof useReportDraft>
