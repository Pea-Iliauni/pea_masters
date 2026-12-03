/**
 * A report's page: visuals on a grid of 12 columns. While editing, a visual is moved by its header and resized from its
 * corner. The one being dragged follows the pointer exactly (its style is set directly, not through React); the page
 * only redraws when it would land somewhere else, and the others glide there. The charts themselves are drawn by the
 * parent ("bodies"), so dragging never redraws them.
 */
import { useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { GripVertical, Pencil, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { COLUMNS, inOrder, place, ROW, type Page, type Visual } from "@/lib/report-model"

type Spot = Pick<Visual, "left" | "top" | "width" | "height">
type Drag = { id: string; kind: "move" | "size"; to: Partial<Spot> }
/** What the pointer is doing; changes every frame, so it's never shown through React */
type Live = {
  id: string; kind: "move" | "size"; slot: HTMLElement; scroller: Element; started: boolean
  startX: number; startY: number; x: number; y: number; grabX: number; grabY: number; frame: number
}

const START = 4 // pixels before a press becomes a drag, so a click stays a click
const EDGE = 70 // pixels from the top or bottom where the page scrolls along

function scrollerOf(element: HTMLElement): Element {
  for (let e = element.parentElement; e; e = e.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) return e
  }
  return document.scrollingElement ?? document.documentElement
}

export function Canvas({ page, editing, selectedId, onSelect, onPlace, onRemove, titleOf, bodies, goneDown, onUp }: {
  page: Page; editing: boolean; selectedId: string; onSelect: (id: string) => void; onPlace: (visuals: Visual[]) => void
  onRemove: (visual: Visual) => void; titleOf: (v: Visual) => string; bodies: Record<string, React.ReactNode>
  goneDown: (id: string) => boolean; onUp: (id: string) => void
}) {
  const t = useT()
  const grid = useRef<HTMLDivElement>(null)
  const live = useRef<Live | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const stop = useRef<() => void>(() => {})
  useEffect(() => () => stop.current(), [])

  const shown = drag ? place(page.visuals, drag.id, drag.to) : page.visuals
  const lines = Math.max(0, ...shown.map(v => v.top + v.height), ...(drag ? page.visuals.map(v => v.top + v.height) : []))

  const press = (event: React.PointerEvent<HTMLElement>, v: Visual, kind: "move" | "size") => {
    if (event.button !== 0 || live.current || (event.target as Element).closest("button")) return
    const slot = event.currentTarget.closest<HTMLElement>(".report-slot")
    const canvas = grid.current
    if (!slot || !canvas || getComputedStyle(slot).position !== "absolute") return // one under another on a phone
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    const box = slot.getBoundingClientRect()
    const l: Live = {
      id: v.id, kind, slot, scroller: scrollerOf(canvas), started: false, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      grabX: kind === "move" ? event.clientX - box.left : event.clientX - box.right, grabY: kind === "move" ? event.clientY - box.top : event.clientY - box.bottom, frame: 0,
    }
    live.current = l
    let landing: Partial<Spot> = {}

    /** Every frame: the block under the pointer, where it would land, and scrolling near the edges */
    const step = () => {
      const area = canvas.getBoundingClientRect()
      const cell = area.width / COLUMNS
      const view = l.scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : l.scroller.getBoundingClientRect()
      const above = view.top + EDGE - l.y, below = l.y - (view.bottom - EDGE)
      if (above > 0) l.scroller.scrollTop -= Math.min(18, above / 4)
      else if (below > 0) l.scroller.scrollTop += Math.min(18, below / 4)
      const x = l.x - area.left - l.grabX, y = l.y - area.top - l.grabY
      let to: Partial<Spot>
      if (kind === "move") {
        const left = Math.max(0, Math.min(x, area.width - v.width * cell)), top = Math.max(0, y)
        l.slot.style.transform = `translate(${left}px, ${top}px)`
        to = { left: Math.round(left / cell), top: Math.round(top / ROW) }
      } else {
        const width = Math.max(2 * cell, Math.min(x - v.left * cell, area.width - v.left * cell)), height = Math.max(2 * ROW, Math.min(y - v.top * ROW, 30 * ROW))
        l.slot.style.width = `${width}px`
        l.slot.style.height = `${height}px`
        to = { width: Math.round(width / cell), height: Math.round(height / ROW) }
      }
      if (JSON.stringify(to) !== JSON.stringify(landing)) {
        landing = to
        setDrag({ id: v.id, kind, to })
      }
      l.frame = requestAnimationFrame(step)
    }
    const move = (e: PointerEvent) => {
      l.x = e.clientX
      l.y = e.clientY
      if (!l.started && Math.hypot(l.x - l.startX, l.y - l.startY) >= START) {
        l.started = true
        step()
      }
    }
    const end = (keep: boolean) => {
      cancelAnimationFrame(l.frame)
      handle.removeEventListener("pointermove", move)
      handle.removeEventListener("pointerup", up)
      handle.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", escape)
      for (const name of ["transform", "width", "height"] as const) l.slot.style[name] = ""
      live.current = null
      stop.current = () => {}
      setDrag(null)
      if (!keep) return
      if (!l.started) onSelect(v.id)
      else {
        const next = place(page.visuals, v.id, landing)
        if (JSON.stringify(next) !== JSON.stringify(page.visuals)) onPlace(next)
        onSelect(v.id)
      }
    }
    const up = () => end(true)
    const cancel = () => end(false)
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") end(false) }
    handle.addEventListener("pointermove", move)
    handle.addEventListener("pointerup", up)
    handle.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", escape)
    stop.current = () => end(false)
  }

  if (page.visuals.length === 0) return <section className="dashboard-card report-empty"><p className="stats-muted">{editing ? t("An empty page. Add a visual from the Visuals pane.") : t("This page is empty.")}</p></section>

  const order = new Map(inOrder(shown).map((v, i) => [v.id, i]))
  const spot = (v: Spot) => ({ "--left": v.left, "--top": v.top, "--width": v.width, "--height": v.height }) as React.CSSProperties
  const landing = drag && shown.find(v => v.id === drag.id)
  return (
    <div ref={grid} className={`report-canvas${editing ? " editing" : ""}${drag ? " dragging" : ""}`} style={{ "--lines": lines } as React.CSSProperties}>
      {landing && <div className="report-slot report-landing" style={spot(landing)} aria-hidden="true"><div /></div>}
      {/* While editing, the order in the page doesn't change, so blocks glide to their place instead of jumping */}
      {(editing ? page.visuals : inOrder(shown)).map(original => {
        const v = shown.find(s => s.id === original.id) ?? original
        // The dragged block keeps its own place underneath: the pointer moves it
        const at = drag?.id === v.id ? original : v
        const title = titleOf(v)
        return (
          <div key={v.id} className={`report-slot${drag?.id === v.id ? " held" : ""}`} style={{ ...spot(at), order: order.get(v.id) }}>
            <section aria-label={title} className={`dashboard-card report-visual${editing && v.id === selectedId ? " selected" : ""}${v.type === "text" ? " plain" : ""}`}>
              {(v.type !== "text" || editing) && (
                <header className={editing ? "report-visual-head movable" : "report-visual-head"} onPointerDown={editing ? event => press(event, original, "move") : undefined}>
                  {editing && <GripVertical className="report-grip" aria-hidden="true" />}
                  <h2 className="report-visual-title">{title}</h2>
                  {goneDown(v.id) && <button type="button" className="text-action" onClick={() => onUp(v.id)}>{t("Back up")}</button>}
                  {editing && <>
                    <Button variant="ghost" size="icon-sm" aria-pressed={v.id === selectedId} aria-label={t("Edit {title}", { title })} title={t("Edit")} onClick={() => onSelect(v.id === selectedId ? "" : v.id)}><Pencil /></Button>
                    <Button variant="ghost" size="icon-sm" className="report-remove" aria-label={t("Remove {title}", { title })} title={t("Remove")} onClick={() => onRemove(v)}><Trash2 /></Button>
                  </>}
                </header>
              )}
              <div className="report-visual-body" tabIndex={0}>{bodies[v.id]}</div>
              {editing && <span className="report-resize" aria-hidden="true" onPointerDown={event => press(event, original, "size")} />}
            </section>
          </div>
        )
      })}
    </div>
  )
}
