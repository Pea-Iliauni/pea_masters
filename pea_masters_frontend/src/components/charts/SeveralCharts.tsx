/** Charts for several variables at once, built like those in Charts.tsx */
import { fmt } from "@/lib/statistics"
import { Figure, XAxis, YAxis } from "./parts"
import { fit, M, scale, ticks } from "./scales"
import "./Charts.css"

const series = (index: number) => `var(--series-${(index % 8) + 1})`
/** A little room around the points, so none sits on the edge */
const padded = (values: number[]): [number, number] => {
  const lo = Math.min(...values), hi = Math.max(...values), room = (hi - lo || 1) * 0.06
  return [lo - room, hi + room]
}

/** A table coloured from one end to the other, with every number written in it */
export function Diverging({ rows, columns, values, limit, low, high, label }: { rows: string[]; columns: string[]; values: number[][]; limit: number; low: string; high: string; label: string }) {
  const colour = (v: number) => `color-mix(in srgb, var(--series-${v < 0 ? 8 : 1}) ${Math.round(48 * Math.min(1, Math.abs(v) / limit))}%, var(--card))`
  return (
    <figure className="chart">
      <div className="data-table-wrap" tabIndex={0} role="region" aria-label={label}>
        <table className="chart-diverging">
          <thead><tr><td />{columns.map((c, j) => <th key={j} scope="col">{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={r}><th scope="row">{r}</th>{columns.map((_, j) => <td key={j} style={{ background: colour(values[i][j]) }}>{values[i][j].toFixed(2)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <figcaption>Red: {low}. Blue: {high}. Pale: around zero.</figcaption>
    </figure>
  )
}

/** A small scatter plot for every pair, with each variable's histogram on the diagonal */
export function PairPlots({ variables, points }: { variables: string[]; points: { name: string; values: number[] }[] }) {
  const most = 6
  const shown = variables.slice(0, most)
  const cell = 118, gap = 8
  const H = shown.length * (cell + gap)
  return (
    <div className="data-table-wrap" tabIndex={0} role="region" aria-label="Scatter plots of every pair (scrolls sideways)">
      <div style={{ minWidth: shown.length * 96 }}>
        <Figure height={H} label={`Scatter plots of every pair of ${shown.join(", ")}`}
          caption={`Each row and column is a variable; its histogram is on the diagonal.${variables.length > most ? ` The first ${most} of ${variables.length} are drawn.` : ""}`}
          numbers={<table><thead><tr><th>Person</th>{shown.map(v => <th key={v}>{v}</th>)}</tr></thead><tbody>{points.map((p, i) => <tr key={i}><td>{p.name}</td>{shown.map((v, j) => <td key={v}>{fmt(p.values[j])}</td>)}</tr>)}</tbody></table>}>
          {W => {
            const w = W / shown.length - gap
            return shown.flatMap((rowName, i) => shown.map((columnName, j) => {
              const left = j * (w + gap), top = i * (cell + gap)
              const xs = points.map(p => p.values[j]), ys = points.map(p => p.values[i])
              const x = scale(...padded(xs), left + 3, left + w - 3), y = scale(...padded(ys), top + cell - 3, top + 18)
              if (i === j) {
                const lo = Math.min(...xs), hi = Math.max(...xs), size = (hi - lo || 1) / 8
                const bins = Array.from({ length: 8 }, (_, b) => xs.filter(v => Math.min(7, Math.floor((v - lo) / size)) === b).length)
                const tall = Math.max(...bins), bar = (w - 6) / 8
                return <g key={`${i}-${j}`}><rect className="chart-frame" x={left} y={top} width={w} height={cell} />
                  {bins.map((count, b) => <rect key={b} className="chart-bar" x={left + 3 + b * bar} width={Math.max(1, bar - 1)} y={top + cell - 2 - (count / tall) * (cell - 26)} height={(count / tall) * (cell - 26)} />)}
                  <text className="chart-mini-title" x={left + 4} y={top + 13} data-full={columnName} data-fit={w - 4}>{fit(columnName, w - 4)}</text></g>
              }
              return <g key={`${i}-${j}`}><rect className="chart-frame" x={left} y={top} width={w} height={cell} />
                {points.map((p, k) => <circle key={k} className="chart-dot" cx={x(p.values[j])} cy={y(p.values[i])} r={2.5}><title>{`${p.name}: ${columnName} ${fmt(p.values[j])}, ${rowName} ${fmt(p.values[i])}`}</title></circle>)}</g>
            }))
          }}
        </Figure>
      </div>
    </div>
  )
}

/** Each estimate as a dot with its 95% range; a range that crosses zero could be no effect */
export function Estimates({ items, label }: { items: { label: string; value: number; low: number; high: number; clear: boolean }[]; label: string }) {
  const row = 32
  const H = M.top + items.length * row + M.bottom
  const lo = Math.min(0, ...items.map(i => i.low)), hi = Math.max(0, ...items.map(i => i.high))
  return (
    <Figure height={H} label={label} caption="The dot is the estimate, the line its 95% range. Hollow dots aren't clearly different from zero."
      numbers={<table><thead><tr><th>Variable</th><th>Standardized</th><th>From</th><th>To</th></tr></thead><tbody>{items.map(i => <tr key={i.label}><td>{i.label}</td><td>{fmt(i.value, 2)}</td><td>{fmt(i.low, 2)}</td><td>{fmt(i.high, 2)}</td></tr>)}</tbody></table>}>
      {W => {
        const left = Math.min(230, Math.round(W * 0.36)), x = scale(lo, hi === lo ? lo + 1 : hi, left + 8, W - M.right)
        return <>
          <line className="chart-marker-line" x1={x(0)} x2={x(0)} y1={M.top} y2={H - M.bottom} />
          {items.map((item, i) => {
            const cy = M.top + i * row + row / 2
            return <g key={item.label}>
              <text className="chart-label" x={left - 8} y={cy + 4} textAnchor="end" data-full={item.label} data-fit={left - 12}>{fit(item.label, left - 12)}</text>
              <line className="chart-whisker" x1={x(item.low)} x2={x(item.high)} y1={cy} y2={cy} />
              <circle cx={x(item.value)} cy={cy} r={5} fill={item.clear ? "var(--chart-main, var(--primary))" : "var(--card)"} stroke="var(--chart-main, var(--primary))" strokeWidth={2}><title>{`${item.label}: ${fmt(item.value, 2)} (${fmt(item.low, 2)} to ${fmt(item.high, 2)})`}</title></circle>
            </g>
          })}
          <g className="chart-axis"><line x1={left} x2={W - M.right} y1={H - M.bottom} y2={H - M.bottom} />
            {ticks(lo, hi).map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={H - M.bottom} y2={H - M.bottom + 4} /><text x={x(v)} y={H - M.bottom + 16} textAnchor="middle">{fmt(v, 2)}</text></g>)}
            <text className="chart-axis-title" x={(left + W - M.right) / 2} y={H - 7} textAnchor="middle">Standardized estimate</text></g>
        </>
      }}
    </Figure>
  )
}

/** Average per combination: lines that aren't parallel mean one category's effect depends on the other */
export function Interaction({ rows, columns, rowsLabel, columnsLabel, yLabel, mean }: { rows: string[]; columns: string[]; rowsLabel: string; columnsLabel: string; yLabel: string; mean: (row: string, column: string) => number | null }) {
  const H = 320
  const all = rows.flatMap(r => columns.map(c => mean(r, c))).filter(v => v !== null)
  const [lo, hi] = padded(all)
  return (
    <div className="chart-with-legend">
      <p className="chart-legend-title">{columnsLabel}</p>
      <ul className="chart-legend">{columns.map((c, j) => <li key={c}><svg width={14} height={14} aria-hidden="true"><Mark index={j} x={7} y={7} /></svg>{c}</li>)}</ul>
      <Figure height={H} label={`Average ${yLabel} by ${rowsLabel} and ${columnsLabel}`} caption="Lines that aren't parallel: the effect of one category depends on the other."
        numbers={<table><thead><tr><th></th>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r}><td>{r}</td>{columns.map(c => <td key={c}>{fmt(mean(r, c))}</td>)}</tr>)}</tbody></table>}>
        {W => {
          const y = scale(lo, hi, H - M.bottom, M.top), step = (W - M.left - M.right) / rows.length
          const x = (i: number) => M.left + step * (i + 0.5)
          return <>
            <YAxis W={W} y={y} values={ticks(lo, hi)} label={yLabel} height={H} />
            {columns.map((c, j) => {
              const points = rows.flatMap((r, i) => { const v = mean(r, c); return v === null ? [] : [{ x: x(i), y: y(v), r, v }] })
              return <g key={c}>
                <polyline fill="none" stroke={series(j)} strokeWidth={2} points={points.map(p => `${p.x},${p.y}`).join(" ")} />
                {points.map(p => <g key={p.r}><Mark index={j} x={p.x} y={p.y} /><title>{`${p.r}, ${c}: ${fmt(p.v)}`}</title></g>)}
              </g>
            })}
            <g className="chart-axis">{rows.map((r, i) => <text key={r} x={x(i)} y={H - M.bottom + 18} textAnchor="middle" data-full={r} data-fit={step - 6}>{fit(r, step - 6)}</text>)}
              <text className="chart-axis-title" x={(M.left + W - M.right) / 2} y={H - 4} textAnchor="middle">{rowsLabel}</text></g>
          </>
        }}
      </Figure>
    </div>
  )
}

/** A group's mark: its own colour and its own shape, so groups differ without colour too */
function Mark({ index, x, y }: { index: number; x: number; y: number }) {
  const style = { fill: series(index), stroke: "var(--card)", strokeWidth: 1 }
  const r = 5
  const around = (n: number, turn: number) => Array.from({ length: n }, (_, i) => `${x + r * 1.25 * Math.sin(turn + (2 * Math.PI * i) / n)},${y - r * 1.25 * Math.cos(turn + (2 * Math.PI * i) / n)}`).join(" ")
  switch (index % 6) {
    case 0: return <circle cx={x} cy={y} r={r} {...style} />
    case 1: return <polygon points={around(3, 0)} {...style} />
    case 2: return <rect x={x - r} y={y - r} width={2 * r} height={2 * r} {...style} />
    case 3: return <polygon points={around(4, 0)} {...style} />
    case 4: return <polygon points={around(3, Math.PI)} {...style} />
    default: return <polygon points={around(5, 0)} {...style} />
  }
}

/** People on two patterns, marked by group; arrows show where each variable is high */
export function PeopleMap({ points, groups, arrows, xLabel, yLabel, label }: {
  points: { name: string; group: string; x: number; y: number }[]; groups: string[]; arrows?: { label: string; x: number; y: number }[]; xLabel: string; yLabel: string; label: string
}) {
  const H = 420
  // Arrows are drawn to fit the people: their direction and relative length are what matter
  const reach = Math.max(...points.flatMap(p => [Math.abs(p.x), Math.abs(p.y)])) || 1
  const longest = Math.max(1e-9, ...(arrows ?? []).map(a => Math.hypot(a.x, a.y)))
  const tips = (arrows ?? []).map(a => ({ ...a, x: (a.x / longest) * reach * 0.8, y: (a.y / longest) * reach * 0.8 }))
  const [x0, x1] = padded([...points, ...tips].map(p => p.x).concat(0)), [y0, y1] = padded([...points, ...tips].map(p => p.y).concat(0))
  return (
    <div className="chart-with-legend">
      {groups.length > 0 && <ul className="chart-legend">{groups.map((g, i) => <li key={g}><svg width={14} height={14} aria-hidden="true"><Mark index={i} x={7} y={7} /></svg>{g}</li>)}</ul>}
      <Figure height={H} label={label} numbers={<table><thead><tr><th>Person</th>{groups.length > 0 && <th>Group</th>}<th>{xLabel}</th><th>{yLabel}</th></tr></thead><tbody>{points.map((p, i) => <tr key={i}><td>{p.name}</td>{groups.length > 0 && <td>{p.group}</td>}<td>{fmt(p.x, 2)}</td><td>{fmt(p.y, 2)}</td></tr>)}</tbody></table>}>
        {W => {
          const x = scale(x0, x1, M.left, W - M.right), y = scale(y0, y1, H - M.bottom, M.top)
          // Labels of arrows that end near each other are moved apart
          const labels = tips.map(t => ({ ...t, px: x(t.x), py: y(t.y) })).sort((a, b) => a.py - b.py)
          const placed: { px: number; py: number }[] = []
          return <>
            <YAxis W={W} y={y} values={ticks(y0, y1)} label={yLabel} height={H} />
            {points.map((p, i) => <g key={i}><Mark index={Math.max(0, groups.indexOf(p.group))} x={x(p.x)} y={y(p.y)} /><title>{`${p.name}${p.group ? ` (${p.group})` : ""}`}</title></g>)}
            {labels.map(t => {
              const right = t.px > W / 2
              let at = t.py + (t.y >= 0 ? -4 : 12)
              while (placed.some(q => Math.abs(q.px - t.px) < 120 && Math.abs(q.py - at) < 13)) at += 13
              placed.push({ px: t.px, py: at })
              return <g key={t.label}><line className="chart-arrow" x1={x(0)} y1={y(0)} x2={t.px} y2={t.py} /><circle cx={t.px} cy={t.py} r={2.5} fill="var(--foreground)" />
                <text className="chart-label" x={t.px} y={at} textAnchor={right ? "end" : "start"} data-full={t.label} data-fit={170}>{fit(t.label, 170)}</text></g>
            })}
            <XAxis W={W} x={x} values={ticks(x0, x1)} y={H - M.bottom} label={xLabel} />
          </>
        }}
      </Figure>
    </div>
  )
}
