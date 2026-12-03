/**
 * More charts for Statistics, built like those in Charts.tsx. Several series use the fixed colours --series-1 to
 * --series-8 (Charts.css), always with a legend, and every chart has its numbers in a table.
 */
import type { Point } from "@/lib/statistics"
import { fmt } from "@/lib/statistics"
import { densityOf, foldColumns, type Counts } from "@/lib/plots"
import { Figure, XAxis, YAxis } from "./parts"
import { pickProps, type Pickable } from "./pick"
import { fit, M, scale, ticks } from "./scales"
import "./Charts.css"

type Values = { label: string; n: number; values: number[] }

const series = (index: number) => `var(--series-${(index % 8) + 1})`

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return <ul className="chart-legend">{items.map(item => <li key={item.label}><span aria-hidden="true" style={{ background: item.color }} />{item.label}</li>)}</ul>
}

/** The bottom axis of a chart with a label column on its left */
function LeftLabelAxis({ x, values, left, end, H, label }: { x: (v: number) => number; values: number[]; left: number; end: number; H: number; label: string }) {
  return (
    <g className="chart-axis"><line x1={left} x2={end} y1={H - M.bottom} y2={H - M.bottom} />
      {values.map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={H - M.bottom} y2={H - M.bottom + 4} /><text x={x(v)} y={H - M.bottom + 16} textAnchor="middle">{fmt(v)}</text></g>)}
      <text className="chart-axis-title" x={(left + end) / 2} y={H - 7} textAnchor="middle">{label}</text></g>
  )
}

/** One row per group: every person a dot, or (violin) the shape of where the values are, with the median marked */
function GroupRows({ groups, xLabel, label, violin, ...pick }: Pickable & { groups: Values[]; xLabel: string; label: string; violin: boolean }) {
  const row = violin ? 56 : 40
  const H = M.top + groups.length * row + M.bottom
  const all = groups.flatMap(g => g.values)
  const lo = Math.min(...all), hi = Math.max(...all)
  const numbers = <table><thead><tr><th>Group</th><th>Values</th></tr></thead><tbody>{groups.map(g => <tr key={g.label}><td>{g.label} ({g.n})</td><td>{[...g.values].sort((a, b) => a - b).map(v => fmt(v)).join(", ")}</td></tr>)}</tbody></table>
  return (
    <Figure choosing={Boolean(pick.onPick)} height={H} label={label} numbers={numbers}
      caption={violin ? "Wider means more people there; the line is the median. Groups too small for a shape show dots." : "One dot per person; the line is the median."}>
      {W => {
        const left = Math.min(190, Math.round(W * 0.32))
        const x = scale(lo, hi, left + 6, W - M.right)
        return <>
          {groups.map((g, i) => {
            const cy = M.top + i * row + row / 2
            const curve = violin ? densityOf(g.values) : null
            const top = curve ? Math.max(...curve.map(p => p.y)) : 1
            const half = row / 2 - 6
            const sorted = [...g.values].sort((a, b) => a - b)
            const median = (sorted[Math.floor((g.n - 1) / 2)] + sorted[Math.ceil((g.n - 1) / 2)]) / 2
            const outline = curve && [...curve.map(p => `${x(p.x)},${cy - (p.y / top) * half}`), ...[...curve].reverse().map(p => `${x(p.x)},${cy + (p.y / top) * half}`)].join(" ")
            const seen = new Map<number, number>()
            return (
              <g key={g.label} {...pickProps(g.label, pick, ` (${g.n})`)}>
                <text className="chart-label" x={left - 8} y={cy + 4} textAnchor="end" data-full={`${g.label} (${g.n})`} data-fit={left - 12}>{fit(`${g.label} (${g.n})`, left - 12)}</text>
                {!outline && <line className="chart-median" x1={x(median)} x2={x(median)} y1={cy - half * 0.7} y2={cy + half * 0.7} />}
                {outline ? <polygon className="chart-box" points={outline}><title>{`${g.label}: median ${fmt(median)}`}</title></polygon>
                  : g.values.map((v, j) => {
                    // The same value more than once: dots go above and below the line in turn, so each shows
                    const before = seen.get(v) ?? 0
                    seen.set(v, before + 1)
                    const offset = Math.ceil(before / 2) * 5 * (before % 2 ? -1 : 1)
                    return <circle key={j} className="chart-dot" cx={x(v)} cy={cy + Math.max(-half, Math.min(half, offset))} r={4}><title>{fmt(v)}</title></circle>
                  })}
                {outline && <line className="chart-median" x1={x(median)} x2={x(median)} y1={cy - half * 0.7} y2={cy + half * 0.7} />}
              </g>
            )
          })}
          <LeftLabelAxis x={x} values={ticks(lo, hi)} left={left} end={W - M.right} H={H} label={xLabel} />
        </>
      }}
    </Figure>
  )
}

export const Violin = (props: Pickable & { groups: Values[]; xLabel: string; label: string }) => <GroupRows {...props} violin />
export const Strip = (props: Pickable & { groups: Values[]; xLabel: string; label: string }) => <GroupRows {...props} violin={false} />

/** A line through points, in the order of x; "area" fills under it, "steps" goes up at each value, "dots" marks them */
export function LineChart({ points, xLabel, yLabel, label, caption, area, steps, dots, showY = true }: {
  points: Point[]; xLabel: string; yLabel: string; label: string; caption?: string; area?: boolean; steps?: boolean; dots?: boolean; showY?: boolean
}) {
  const H = 280
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs)
  const y0 = area || steps ? 0 : Math.min(...ys), y1 = steps ? 100 : Math.max(...ys)
  return (
    <Figure height={H} label={label} caption={caption}
      numbers={<table><thead><tr><th>{xLabel}</th><th>{yLabel}</th></tr></thead><tbody>{points.map((p, i) => <tr key={i}><td>{fmt(p.x)}</td><td>{fmt(p.y, area ? 4 : 1)}</td></tr>)}</tbody></table>}>
      {W => {
        const x = scale(x0, x1, M.left, W - M.right), y = scale(y0, y1, H - M.bottom, M.top)
        const path = points.flatMap((p, i) => (steps && i > 0 ? [`${x(p.x)},${y(points[i - 1].y)}`, `${x(p.x)},${y(p.y)}`] : [`${x(p.x)},${y(p.y)}`]))
        return <>
          {showY && <YAxis W={W} y={y} values={ticks(y0, y1)} label={yLabel} height={H} />}
          {area && <polygon className="chart-area" points={[`${x(x0)},${H - M.bottom}`, ...path, `${x(x1)},${H - M.bottom}`].join(" ")} />}
          <polyline className="chart-line" points={path.join(" ")} />
          {dots && points.map((p, i) => <circle key={i} className="chart-dot" cx={x(p.x)} cy={y(p.y)} r={4}><title>{`${fmt(p.x)}: ${fmt(p.y)}`}</title></circle>)}
          <XAxis W={W} x={x} values={ticks(x0, x1)} y={H - M.bottom} label={xLabel} />
        </>
      }}
    </Figure>
  )
}

/** Two categories as bars: side by side (grouped), on top of each other (stacked) or as shares of each row */
export function SeriesBars({ data, mode, label, columnsLabel, caption, ...pick }: Pickable & { data: Counts; mode: "grouped" | "stacked" | "shares"; label: string; columnsLabel: string; caption?: string }) {
  const { rows, columns, counts } = foldColumns(data)
  const totals = counts.map(row => row.reduce((a, b) => a + b, 0))
  const thick = 14
  const row = mode === "grouped" ? columns.length * (thick + 2) + 14 : 34
  const H = M.top + rows.length * row + M.bottom
  const hi = mode === "shares" ? 100 : Math.max(1, ...(mode === "stacked" ? totals : counts.flat()))
  const said = (i: number, j: number) => `${rows[i]}, ${columns[j]}: ${counts[i][j]} of ${totals[i]}${totals[i] ? ` (${fmt((100 * counts[i][j]) / totals[i], 0)}%)` : ""}`
  return (
    <div className="chart-with-legend">
      <p className="chart-legend-title">{columnsLabel}</p>
      <Legend items={columns.map((c, j) => ({ label: c, color: series(j) }))} />
      <Figure choosing={Boolean(pick.onPick)} height={H} label={label} caption={caption} numbers={<table><thead><tr><th></th>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={r}><td>{r}</td>{counts[i].map((c, j) => <td key={j}>{c}{totals[i] ? ` (${fmt((100 * c) / totals[i], 0)}%)` : ""}</td>)}</tr>)}</tbody></table>}>
        {W => {
          const left = Math.min(190, Math.round(W * 0.32)), end = W - M.right - 24
          const x = scale(0, hi, left, end)
          return <>
            {rows.map((r, i) => {
              const top = M.top + i * row
              const sizes = counts[i].map(c => (mode === "shares" ? (totals[i] ? (100 * c) / totals[i] : 0) : c))
              return (
                <g key={r} {...pickProps(r, pick, ` (${totals[i]})${mode === "grouped" ? `: ${counts[i].join(", ")}` : ""}`)}>
                  <text className="chart-label" x={left - 8} y={top + row / 2 + 4} textAnchor="end" data-full={`${r} (${totals[i]})`} data-fit={left - 12}>{fit(`${r} (${totals[i]})`, left - 12)}</text>{" "}
                  {sizes.map((size, j) => {
                    const width = x(size) - left
                    if (mode === "grouped") {
                      return <g key={j}><rect x={left} y={top + 7 + j * (thick + 2)} height={thick} width={Math.max(0, width)} rx={2} fill={series(j)}><title>{said(i, j)}</title></rect>
                        <text className="chart-value" x={x(size) + 4} y={top + 7 + j * (thick + 2) + 11}>{counts[i][j]}</text>{" "}</g>
                    }
                    const start = x(sizes.slice(0, j).reduce((a, b) => a + b, 0))
                    // A gap of the card's colour between neighbours keeps them apart without relying on colour
                    return size > 0 && <rect key={j} x={start} y={top + 6} height={row - 12} width={Math.max(1, width - 2)} rx={2} fill={series(j)}><title>{said(i, j)}</title></rect>
                  })}
                </g>
              )
            })}
            <LeftLabelAxis x={x} values={ticks(0, hi, 4).filter(v => mode === "shares" || Number.isInteger(v))} left={left} end={end} H={H} label={mode === "shares" ? "Share of people (%)" : "People"} />
          </>
        }}
      </Figure>
    </div>
  )
}

export type Changed = { id: string; name: string; before: number; now: number; change: number }

const RISE = "var(--series-1)", FALL = "var(--series-2)", SAME = "var(--color-neutral-400)"
const colorOf = (p: Changed) => (p.change > 0 ? RISE : p.change < 0 ? FALL : SAME)
const DIRECTIONS = [{ label: "Rose", color: RISE }, { label: "Fell (dashed)", color: FALL }, { label: "Same", color: SAME }]
const signed = (v: number) => `${v > 0 ? "+" : ""}${fmt(v)}`

function ChangeTable({ people, before, now }: { people: Changed[]; before: string; now: string }) {
  return <table><thead><tr><th>Person</th><th>{before}</th><th>{now}</th><th>Change</th></tr></thead><tbody>{people.map(p => <tr key={p.id}><td>{p.name}</td><td>{fmt(p.before)}</td><td>{fmt(p.now)}</td><td>{signed(p.change)}</td></tr>)}</tbody></table>
}

/** One line per person, from the earlier period to the later */
export function SlopeChart({ people, before, now, yLabel, label }: { people: Changed[]; before: string; now: string; yLabel: string; label: string }) {
  const H = 340
  const all = people.flatMap(p => [p.before, p.now])
  const lo = Math.min(...all), hi = Math.max(...all)
  return (
    <div className="chart-with-legend">
      <Legend items={DIRECTIONS} />
      <Figure height={H} label={label} numbers={<ChangeTable people={people} before={before} now={now} />}>
        {W => {
          const y = scale(lo, hi, H - M.bottom, M.top)
          const a = M.left + 50, b = W - M.right - 50
          return <>
            <YAxis W={W} y={y} values={ticks(lo, hi)} label={yLabel} height={H} />
            {people.map(p => (
              <g key={p.id} className="chart-slope" style={{ stroke: colorOf(p), fill: colorOf(p) }}>
                <line x1={a} x2={b} y1={y(p.before)} y2={y(p.now)} strokeDasharray={p.change < 0 ? "5 4" : undefined} />
                <circle cx={a} cy={y(p.before)} r={4} /><circle cx={b} cy={y(p.now)} r={4} />
                <title>{`${p.name}: ${fmt(p.before)} to ${fmt(p.now)} (${signed(p.change)})`}</title>
              </g>
            ))}
            <g className="chart-axis">
              <text x={a} y={H - M.bottom + 20} textAnchor="middle" data-full={before} data-fit={W / 2 - 40}>{fit(before, W / 2 - 40)}</text>
              <text x={b} y={H - M.bottom + 20} textAnchor="middle" data-full={now} data-fit={W / 2 - 40}>{fit(now, W / 2 - 40)}</text>
            </g>
          </>
        }}
      </Figure>
    </div>
  )
}

/** Each person's change, the biggest rise first; long lists show both ends */
export function ChangeBars({ people, before, now, xLabel, label }: { people: Changed[]; before: string; now: string; xLabel: string; label: string }) {
  const most = 30
  const shown = people.length > most ? [...people.slice(0, most / 2), ...people.slice(-most / 2)] : people
  const row = 24
  const H = M.top + shown.length * row + M.bottom
  const lo = Math.min(0, ...shown.map(p => p.change)), hi = Math.max(0, ...shown.map(p => p.change))
  return (
    <div className="chart-with-legend">
      <Legend items={DIRECTIONS.map(d => ({ ...d, label: d.label.replace(" (dashed)", "") }))} />
      <Figure height={H} label={label} caption={people.length > most ? `The ${most / 2} biggest rises and the ${most / 2} biggest falls of ${people.length} people; the numbers below have everyone.` : undefined}
        numbers={<ChangeTable people={people} before={before} now={now} />}>
        {W => {
          const left = Math.min(170, Math.round(W * 0.3)), end = W - M.right - 34
          const x = scale(lo, hi === lo ? lo + 1 : hi, left + (lo < 0 ? 34 : 0), end)
          return <>
            {shown.map((p, i) => {
              const top = M.top + i * row
              return (
                <g key={p.id}>
                  <text className="chart-label" x={left - 8} y={top + row / 2 + 4} textAnchor="end" data-full={p.name} data-fit={left - 12}>{fit(p.name, left - 12)}</text>
                  <rect x={Math.min(x(0), x(p.change))} y={top + 4} height={row - 8} width={Math.max(1, Math.abs(x(p.change) - x(0)))} rx={2} fill={colorOf(p)}><title>{`${p.name}: ${fmt(p.before)} to ${fmt(p.now)}`}</title></rect>
                  <text className="chart-value" x={x(p.change) + (p.change < 0 ? -4 : 4)} y={top + row / 2 + 4} textAnchor={p.change < 0 ? "end" : "start"}>{signed(p.change)}</text>
                </g>
              )
            })}
            <line className="chart-whisker" x1={x(0)} x2={x(0)} y1={M.top} y2={H - M.bottom} />
            <LeftLabelAxis x={x} values={ticks(lo, hi, 4)} left={left} end={end} H={H} label={xLabel} />
          </>
        }}
      </Figure>
    </div>
  )
}
