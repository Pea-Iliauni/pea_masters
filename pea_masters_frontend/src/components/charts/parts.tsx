/** Pieces the charts are made of: the figure (drawn at its real width) and its axes */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { fmt } from "@/lib/statistics"
import { M } from "./scales"

/** Charts are drawn at the width they're shown at (not stretched), so their text stays the same size everywhere */
function useWidth(): [React.RefObject<HTMLElement | null>, number] {
  const ref = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(640)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

export function Figure({ label, caption, numbers, children, height, choosing }: { choosing?: boolean; label: string; caption?: string; numbers?: ReactNode; children: (width: number) => ReactNode; height: number }) {
  const [ref, W] = useWidth()
  return (
    <figure className="chart" ref={ref as React.RefObject<HTMLElement>}>
      <svg viewBox={`0 0 ${W} ${height}`} width={W} height={height} role={choosing ? "group" : "img"} aria-label={label}>{children(W)}</svg>
      {caption && <figcaption>{caption}</figcaption>}
      {numbers && <details className="chart-numbers"><summary>Show the numbers</summary>{numbers}</details>}
    </figure>
  )
}

export function XAxis({ x, values, y, label, W }: { x: (v: number) => number; values: number[]; y: number; label?: string; W: number }) {
  return (
    <g className="chart-axis">
      <line x1={M.left} x2={W - M.right} y1={y} y2={y} />
      {values.map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={y} y2={y + 4} /><text x={x(v)} y={y + 16} textAnchor="middle">{fmt(v)}</text></g>)}
      {label && <text className="chart-axis-title" x={(M.left + W - M.right) / 2} y={y + 33} textAnchor="middle">{label}</text>}
    </g>
  )
}

export function YAxis({ y, values, label, height, W }: { y: (v: number) => number; values: number[]; label?: string; height: number; W: number }) {
  return (
    <g className="chart-axis">
      {values.map(v => <g key={v}><line className="chart-grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} /><text x={M.left - 6} y={y(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
      {label && <text className="chart-axis-title" transform={`translate(14 ${(M.top + height - M.bottom) / 2}) rotate(-90)`} textAnchor="middle">{label}</text>}
    </g>
  )
}

export function Marker({ x, top, bottom, label, W }: { x: number; top: number; bottom: number; label: string; W: number }) {
  const left = x > W - 110 // near the right edge: the label goes on the left of the line
  // Above the plot area, so it never sits on a bar
  return <g className="chart-marker"><line x1={x} x2={x} y1={top} y2={bottom} /><text x={left ? x - 4 : x + 4} y={top - 3} textAnchor={left ? "end" : "start"}>{label}</text></g>
}
