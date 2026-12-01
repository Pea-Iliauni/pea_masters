/**
 * Charts for Statistics, drawn as plain SVG (no chart library). Colours come from the theme's variables, so they
 * follow every theme and palette. Each chart says what it shows in its label (screen readers) and has its numbers in
 * a table under "Show the numbers".
 */
import { useEffect, useRef, useState, type ReactNode } from "react"
import type { Bin, Box, Point } from "@/lib/statistics"
import { fmt } from "@/lib/statistics"
import "./Charts.css"

const M = { top: 18, right: 16, bottom: 40, left: 52 } // top: room for a marker's label above the plot

function ticks(min: number, max: number, count = 5): number[] {
  if (min === max) return [min]
  const step = 10 ** Math.floor(Math.log10((max - min) / count))
  const nice = [1, 2, 5, 10].map(f => f * step).find(s => (max - min) / s <= count) ?? step * 10
  const out: number[] = []
  for (let v = Math.ceil(min / nice) * nice; v <= max + 1e-9; v += nice) out.push(Number(v.toFixed(10)))
  return out
}

const scale = (d0: number, d1: number, r0: number, r1: number) => (v: number) =>
  d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)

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

function Figure({ label, caption, numbers, children, height }: { label: string; caption?: string; numbers?: ReactNode; children: (width: number) => ReactNode; height: number }) {
  const [ref, W] = useWidth()
  return (
    <figure className="chart" ref={ref as React.RefObject<HTMLElement>}>
      <svg viewBox={`0 0 ${W} ${height}`} width={W} height={height} role="img" aria-label={label}>{children(W)}</svg>
      {caption && <figcaption>{caption}</figcaption>}
      {numbers && <details className="chart-numbers"><summary>Show the numbers</summary>{numbers}</details>}
    </figure>
  )
}

function XAxis({ x, values, y, label, W }: { x: (v: number) => number; values: number[]; y: number; label?: string; W: number }) {
  return (
    <g className="chart-axis">
      <line x1={M.left} x2={W - M.right} y1={y} y2={y} />
      {values.map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={y} y2={y + 4} /><text x={x(v)} y={y + 16} textAnchor="middle">{fmt(v)}</text></g>)}
      {label && <text className="chart-axis-title" x={(M.left + W - M.right) / 2} y={y + 33} textAnchor="middle">{label}</text>}
    </g>
  )
}

function YAxis({ y, values, label, height, W }: { y: (v: number) => number; values: number[]; label?: string; height: number; W: number }) {
  return (
    <g className="chart-axis">
      {values.map(v => <g key={v}><line className="chart-grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} /><text x={M.left - 6} y={y(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
      {label && <text className="chart-axis-title" transform={`translate(14 ${(M.top + height - M.bottom) / 2}) rotate(-90)`} textAnchor="middle">{label}</text>}
    </g>
  )
}

function Marker({ x, top, bottom, label, W }: { x: number; top: number; bottom: number; label: string; W: number }) {
  const left = x > W - 110 // near the right edge: the label goes on the left of the line
  // Above the plot area, so it never sits on a bar
  return <g className="chart-marker"><line x1={x} x2={x} y1={top} y2={bottom} /><text x={left ? x - 4 : x + 4} y={top - 3} textAnchor={left ? "end" : "start"}>{label}</text></g>
}

/** Shortens a label to fit a column of this many pixels (about 6.5 px a character at 11 px) */
const fit = (text: string, pixels: number) => {
  const most = Math.max(6, Math.floor(pixels / 6.5))
  return text.length > most ? `${text.slice(0, most - 1)}…` : text
}

/** Counts per band of values, the density curve over it, and the form's minimum when there is one */
export function Histogram({ bins, density, minimum, xLabel, label }: { bins: Bin[]; density?: Point[]; minimum?: number | null; xLabel: string; label: string }) {
  const H = 260
  const lo = Math.min(bins[0].from, minimum ?? Infinity), hi = Math.max(bins[bins.length - 1].to, minimum ?? -Infinity)
  const top = Math.max(...bins.map(b => b.count))
  const total = bins.reduce((sum, b) => sum + b.count, 0)
  const band = bins[0].to - bins[0].from
  return (
    <Figure height={H} label={label} numbers={<table><thead><tr><th>From</th><th>To</th><th>People</th></tr></thead><tbody>{bins.map(b => <tr key={b.from}><td>{fmt(b.from)}</td><td>{fmt(b.to)}</td><td>{b.count}</td></tr>)}</tbody></table>}>
      {W => {
        const x = scale(lo, hi, M.left, W - M.right), y = scale(0, top, H - M.bottom, M.top)
        // The density is a share per unit: times the count and the band's width, it sits on the bars
        const curve = density?.map(p => `${x(p.x)},${y(p.y * total * band)}`).join(" ")
        return <>
          <YAxis W={W} y={y} values={ticks(0, top, 4).filter(Number.isInteger)} label="People" height={H} />
          {bins.map(b => <rect key={b.from} className="chart-bar" x={x(b.from) + 1} width={Math.max(1, x(b.to) - x(b.from) - 2)} y={y(b.count)} height={H - M.bottom - y(b.count)}><title>{`${fmt(b.from)}–${fmt(b.to)}: ${b.count}`}</title></rect>)}
          {curve && <polyline className="chart-line" points={curve} />}
          {minimum !== undefined && minimum !== null && <Marker W={W} x={x(minimum)} top={M.top} bottom={H - M.bottom} label={`minimum ${fmt(minimum)}`} />}
          <XAxis W={W} x={x} values={ticks(lo, hi)} y={H - M.bottom} label={xLabel} />
        </>
      }}
    </Figure>
  )
}

/** One box per group: median, middle half, whiskers to the last value within 1.5 IQR, outliers as dots */
export function BoxPlots({ groups, xLabel, minimum, label }: { groups: { label: string; n: number; box: Box }[]; xLabel: string; minimum?: number | null; label: string }) {
  const row = 34
  const H = M.top + groups.length * row + M.bottom
  const all = groups.flatMap(g => [g.box.min, g.box.max, ...g.box.outliers]).concat(minimum ?? [])
  const lo = Math.min(...all), hi = Math.max(...all)
  return (
    <Figure height={H} label={label} numbers={<table><thead><tr><th>Group</th><th>n</th><th>Lowest</th><th>Q1</th><th>Median</th><th>Q3</th><th>Highest</th><th>Outliers</th></tr></thead><tbody>{groups.map(g => <tr key={g.label}><td>{g.label}</td><td>{g.n}</td><td>{fmt(g.box.min)}</td><td>{fmt(g.box.q1)}</td><td>{fmt(g.box.median)}</td><td>{fmt(g.box.q3)}</td><td>{fmt(g.box.max)}</td><td>{g.box.outliers.map(o => fmt(o)).join(", ") || "—"}</td></tr>)}</tbody></table>}>
      {W => {
        const left = Math.min(190, Math.round(W * 0.32))
        const x = scale(lo, hi, left, W - M.right)
        return <>
          {groups.map((g, i) => {
            const cy = M.top + i * row + row / 2
            return (
              <g key={g.label}>
                <text className="chart-label" x={left - 8} y={cy + 4} textAnchor="end">{fit(`${g.label} (${g.n})`, left - 12)}</text>
                <line className="chart-whisker" x1={x(g.box.min)} x2={x(g.box.max)} y1={cy} y2={cy} />
                <rect className="chart-box" x={x(g.box.q1)} width={Math.max(1, x(g.box.q3) - x(g.box.q1))} y={cy - 10} height={20} />
                <line className="chart-median" x1={x(g.box.median)} x2={x(g.box.median)} y1={cy - 10} y2={cy + 10} />
                {g.box.outliers.map((o, j) => <circle key={j} className="chart-dot" cx={x(o)} cy={cy} r={3.5} />)}
              </g>
            )
          })}
          {minimum !== undefined && minimum !== null && <Marker W={W} x={x(minimum)} top={M.top} bottom={H - M.bottom} label={`minimum ${fmt(minimum)}`} />}
          <g className="chart-axis"><line x1={left} x2={W - M.right} y1={H - M.bottom} y2={H - M.bottom} />
            {ticks(lo, hi).map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={H - M.bottom} y2={H - M.bottom + 4} /><text x={x(v)} y={H - M.bottom + 16} textAnchor="middle">{fmt(v)}</text></g>)}
            <text className="chart-axis-title" x={(left + W - M.right) / 2} y={H - 7} textAnchor="middle">{xLabel}</text></g>
        </>
      }}
    </Figure>
  )
}

/** One dot per person, with the least-squares line */
export function Scatter({ points, line, xLabel, yLabel, label }: { points: Point[]; line?: { slope: number; intercept: number }; xLabel: string; yLabel: string; label: string }) {
  const H = 300
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return (
    <Figure height={H} label={label} numbers={<table><thead><tr><th>Person</th><th>{xLabel}</th><th>{yLabel}</th></tr></thead><tbody>{points.map((p, i) => <tr key={i}><td>{p.label}</td><td>{fmt(p.x)}</td><td>{fmt(p.y)}</td></tr>)}</tbody></table>}>
      {W => {
        const x = scale(x0, x1, M.left, W - M.right), y = scale(y0, y1, H - M.bottom, M.top)
        return <>
          <YAxis W={W} y={y} values={ticks(y0, y1)} label={yLabel} height={H} />
          {line && <line className="chart-line" x1={x(x0)} x2={x(x1)} y1={y(line.intercept + line.slope * x0)} y2={y(line.intercept + line.slope * x1)} />}
          {points.map((p, i) => <circle key={i} className="chart-dot" cx={x(p.x)} cy={y(p.y)} r={4}><title>{`${p.label ?? ""}: ${fmt(p.x)}, ${fmt(p.y)}`}</title></circle>)}
          <XAxis W={W} x={x} values={ticks(x0, x1)} y={H - M.bottom} label={xLabel} />
        </>
      }}
    </Figure>
  )
}

/** Horizontal bars, with an optional marker per bar (e.g. a part's minimum) */
export function Bars({ bars, valueLabel, label, percent }: { bars: { label: string; value: number | null; marker?: number | null; note?: string }[]; valueLabel: string; label: string; percent?: boolean }) {
  const row = 30
  const H = M.top + bars.length * row + M.bottom
  const hi = percent ? 100 : Math.max(1, ...bars.flatMap(b => [b.value ?? 0, b.marker ?? 0]))
  const markers = bars.some(b => b.marker != null)
  return (
    <Figure height={H} label={label} numbers={<table><thead><tr><th></th><th>{valueLabel}</th>{markers && <th>Minimum</th>}</tr></thead><tbody>{bars.map(b => <tr key={b.label}><td>{b.label}</td><td>{fmt(b.value)}{percent ? "%" : ""}</td>{markers && <td>{fmt(b.marker)}</td>}</tr>)}</tbody></table>}>
      {W => {
        const left = Math.min(230, Math.round(W * 0.36))
        const end = W - M.right - 90 // room for the value written after each bar
        const x = scale(0, hi, left, end)
        return <>
          {bars.map((b, i) => {
            const cy = M.top + i * row + row / 2
            return (
              <g key={b.label}>
                <text className="chart-label" x={left - 8} y={cy + 4} textAnchor="end">{fit(b.label, left - 12)}</text>
                <rect className="chart-bar" x={left} y={cy - 9} height={18} width={Math.max(0, x(b.value ?? 0) - left)} />
                <text className="chart-value" x={x(b.value ?? 0) + 5} y={cy + 4}>{fmt(b.value)}{percent ? "%" : ""}{b.note ? ` ${b.note}` : ""}</text>
                {b.marker != null && <line className="chart-marker-line" x1={x(b.marker)} x2={x(b.marker)} y1={cy - 13} y2={cy + 13} />}
              </g>
            )
          })}
          <g className="chart-axis"><line x1={left} x2={end} y1={H - M.bottom} y2={H - M.bottom} />
            {ticks(0, hi, 4).map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={H - M.bottom} y2={H - M.bottom + 4} /><text x={x(v)} y={H - M.bottom + 16} textAnchor="middle">{fmt(v)}</text></g>)}
            <text className="chart-axis-title" x={(left + end) / 2} y={H - 7} textAnchor="middle">{valueLabel}</text></g>
        </>
      }}
    </Figure>
  )
}

/** Sorted values against a normal distribution's: on the line means normal */
export function QQPlot({ points, label }: { points: Point[]; label: string }) {
  const H = 280
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  // Reference line through the quartiles
  const q = (arr: number[], f: number) => [...arr].sort((a, b) => a - b)[Math.floor(f * (arr.length - 1))]
  const slope = (q(ys, 0.75) - q(ys, 0.25)) / ((q(xs, 0.75) - q(xs, 0.25)) || 1)
  const at = (v: number) => q(ys, 0.25) + slope * (v - q(xs, 0.25))
  return (
    <Figure height={H} label={label}>
      {W => {
        const x = scale(x0, x1, M.left, W - M.right), y = scale(y0, y1, H - M.bottom, M.top)
        return <>
          <YAxis W={W} y={y} values={ticks(y0, y1)} label="Values" height={H} />
          <line className="chart-line" x1={x(x0)} x2={x(x1)} y1={y(at(x0))} y2={y(at(x1))} />
          {points.map((p, i) => <circle key={i} className="chart-dot" cx={x(p.x)} cy={y(p.y)} r={3.5} />)}
          <XAxis W={W} x={x} values={ticks(x0, x1)} y={H - M.bottom} label="Expected if normal (standard deviations)" />
        </>
      }}
    </Figure>
  )
}

/** Counts of each combination of two categories, darker for more */
export function Heatmap({ rows, columns, counts, label }: { rows: string[]; columns: string[]; counts: number[][]; label: string }) {
  const cellH = 32, top = 34
  const H = top + rows.length * cellH + 10
  const most = Math.max(1, ...counts.flat())
  return (
    <Figure height={H} label={label} numbers={<table><thead><tr><th></th>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={r}><td>{r}</td>{counts[i].map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>}>
      {W => {
        const left = Math.min(190, Math.round(W * 0.3))
        const cellW = Math.max(36, (W - left - M.right) / Math.max(1, columns.length))
        return <>
          {columns.map((c, j) => <text key={c} className="chart-label" x={left + j * cellW + cellW / 2} y={top - 10} textAnchor="middle">{fit(c, cellW - 4)}</text>)}
          {rows.map((r, i) => (
            <g key={r}>
              <text className="chart-label" x={left - 8} y={top + i * cellH + cellH / 2 + 4} textAnchor="end">{fit(r, left - 12)}</text>
              {counts[i].map((c, j) => (
                <g key={j}>
                  <rect className="chart-cell" x={left + j * cellW + 1} y={top + i * cellH + 1} width={cellW - 2} height={cellH - 2} style={{ opacity: 0.12 + 0.88 * (c / most) }} />
                  <text className={c / most > 0.55 ? "chart-cell-text strong" : "chart-cell-text"} x={left + j * cellW + cellW / 2} y={top + i * cellH + cellH / 2 + 4} textAnchor="middle">{c}</text>
                </g>
              ))}
            </g>
          ))}
        </>
      }}
    </Figure>
  )
}
