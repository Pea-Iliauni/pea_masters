/** Sums the charts share: the space around a plot, axis steps, and fitting labels */

export const M = { top: 18, right: 16, bottom: 40, left: 52 } // top: room for a marker's label above the plot

export function ticks(min: number, max: number, count = 5): number[] {
  if (min === max) return [min]
  const step = 10 ** Math.floor(Math.log10((max - min) / count))
  const nice = [1, 2, 5, 10].map(f => f * step).find(s => (max - min) / s <= count) ?? step * 10
  const out: number[] = []
  for (let v = Math.ceil(min / nice) * nice; v <= max + 1e-9; v += nice) out.push(Number(v.toFixed(10)))
  return out
}

export const scale = (d0: number, d1: number, r0: number, r1: number) => (v: number) =>
  d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)

/** Shortens a label to fit a column of this many pixels (about 6.5 px a character at 11 px) */
export const fit = (text: string, pixels: number) => {
  const most = Math.max(6, Math.floor(pixels / 6.5))
  return text.length > most ? `${text.slice(0, most - 1)}…` : text
}
