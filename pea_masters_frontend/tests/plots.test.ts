import { describe, expect, test } from "bun:test"
import { bandsOf, boxOf, countsByBands, countsByGroup, cumulativeOf, densityOf, foldColumns, groupsByBand, meanLine, plotsFor, quantile } from "../src/lib/plots"

const number = { kind: "number" as const }, category = { kind: "category" as const }

describe("which plots suit which values", () => {
  test("every kind of pair has several, whichever comes first", () => {
    for (const pair of [[number, number], [category, category], [number, category], [category, number]]) {
      expect(plotsFor(pair[0], pair[1]).length).toBeGreaterThan(3)
    }
    expect(plotsFor(number, category)).toEqual(plotsFor(category, number))
    expect(plotsFor(number)).toContain("histogram")
    expect(plotsFor()).toEqual([])
  })
})

describe("boxes", () => {
  test("quartiles match NumPy's, and far values are outliers", () => {
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75)
    const box = boxOf([10, 12, 12, 13, 14, 15, 15, 15, 16, 18, 95])
    expect(box.median).toBe(15)
    expect(box.outliers).toEqual([95])
    expect(box.max).toBe(18)
  })
})

describe("bands", () => {
  test("few different values keep one band each", () => {
    expect(bandsOf([2, 0, 1, 1]).labels).toEqual(["0", "1", "2"])
  })
  test("everyone is in exactly one band, whatever the values", () => {
    for (let run = 0; run < 300; run++) {
      const values = Array.from({ length: 1 + (run % 40) }, () => Math.round(Math.random() * (run % 3 ? 400 : 8)) / (run % 2 ? 1 : 2))
      const bands = bandsOf(values)
      expect(bands.labels.length).toBeLessThanOrEqual(5)
      const counts = bands.labels.map((_, i) => values.filter(v => bands.of(v) === i).length)
      expect(counts.every(c => c > 0)).toBe(true)
      expect(counts.reduce((a, b) => a + b, 0)).toBe(values.length)
    }
  })
  test("groups and counts keep everyone", () => {
    const points = Array.from({ length: 23 }, (_, i) => ({ x: i, y: (i * 7) % 11 }))
    expect(groupsByBand(points).reduce((sum, g) => sum + g.n, 0)).toBe(23)
    expect(countsByBands(points).counts.flat().reduce((a, b) => a + b, 0)).toBe(23)
    expect(countsByGroup([{ label: "A", values: [1, 2, 3] }, { label: "B", values: [3] }]).counts).toEqual([[1, 1, 1], [0, 0, 1]])
  })
})

test("more than eight columns: the smallest become Other, and nobody is lost", () => {
  const columns = Array.from({ length: 11 }, (_, i) => `c${i}`)
  const folded = foldColumns({ rows: ["r"], columns, counts: [columns.map((_, i) => i + 1)] })
  expect(folded.columns).toEqual(["c4", "c5", "c6", "c7", "c8", "c9", "c10", "Other"])
  expect(folded.counts[0]).toEqual([5, 6, 7, 8, 9, 10, 11, 10])
})

test("the density covers about all of the values, and needs values that vary", () => {
  const curve = densityOf(Array.from({ length: 200 }, (_, i) => i))!
  const area = curve.slice(1).reduce((sum, p, i) => sum + ((p.y + curve[i].y) / 2) * (p.x - curve[i].x), 0)
  expect(area).toBeGreaterThan(0.85)
  expect(area).toBeLessThan(1.01)
  expect(densityOf([5, 5, 5, 5])).toBeNull()
  expect(densityOf([5, 6])).toBeNull()
})

test("the cumulative curve ends at everyone; a line has one point per value", () => {
  expect(cumulativeOf([3, 1, 1, 2])).toEqual([{ x: 1, y: 50 }, { x: 2, y: 75 }, { x: 3, y: 100 }])
  expect(meanLine([{ x: 2, y: 1 }, { x: 1, y: 4 }, { x: 2, y: 3 }])).toEqual([{ x: 1, y: 4 }, { x: 2, y: 2 }])
})
