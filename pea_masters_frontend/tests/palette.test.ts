// Run with: bun test (from pea_masters_frontend)
import { describe, expect, test } from "bun:test"
import { contrast, derivePalette, mix, readPalette, type PaletteInput, type PaletteMode } from "../src/lib/palette"

describe("contrast", () => {
  test("matches the WCAG reference values", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5)
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2)
    expect(contrast("#8c2433", "#ffffff")).toBeCloseTo(contrast("#ffffff", "#8c2433"), 10)
  })

  test("mix gives the two colours at its ends, like color-mix(in oklab)", () => {
    expect(mix("#8c2433", "#ffffff", 1)).toBe("#8c2433")
    expect(mix("#8c2433", "#ffffff", 0)).toBe("#ffffff")
  })
})

const allPass = (input: PaletteInput) => {
  const { checks } = derivePalette(input)
  const failing = checks.filter(check => check.ratio < check.needed)
  return failing.map(check => `${check.label}: ${check.ratio.toFixed(2)} < ${check.needed}`)
}

// Colours people are likely to try, including the awkward ones: pale, neon, mid grey, pure black and white
const awkward = ["#ffff00", "#ffffff", "#000000", "#808080", "#ff0000", "#00ff00", "#0000ff", "#00ffff",
  "#ff00ff", "#f5e1e4", "#fca311", "#14213d", "#3c6e71", "#8c2433", "#7f7f00", "#c0c0c0", "#1a1a1a"]
const modes: PaletteMode[] = ["light", "dark"]

describe("derivePalette keeps every combination readable", () => {
  for (const mode of modes) {
    test(`awkward colours, ${mode}`, () => {
      for (const accent of awkward) {
        for (const background of awkward) {
          for (const highlight of [null, "#ffff00", "#000080"]) {
            expect(allPass({ mode, accent, background, highlight })).toEqual([])
          }
        }
      }
    })
  }

  test("2,000 random palettes", () => {
    let seed = 42 // a fixed seed, so a failure can be reproduced
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
    const colour = () => "#" + Math.floor(random() * 0xffffff).toString(16).padStart(6, "0")
    for (let i = 0; i < 2000; i++) {
      const input: PaletteInput = { mode: random() < 0.5 ? "light" : "dark", accent: colour(), background: colour(),
        highlight: random() < 0.5 ? null : colour() }
      expect({ input, failing: allPass(input) }).toEqual({ input, failing: [] })
    }
  })
})

describe("derivePalette changes as little as it can, and says so", () => {
  test("a dark accent on a light palette is kept", () => {
    const { tokens, adjustments } = derivePalette({ mode: "light", accent: "#14213D", background: "#ffffff", highlight: null })
    expect(tokens.accent).toBe("#14213d")
    expect(tokens.onAccent).toBe("#ffffff")
    expect(adjustments.filter(a => a.label === "Accent")).toEqual([])
  })

  test("yellow on a light palette is darkened, with a note", () => {
    const { tokens, adjustments } = derivePalette({ mode: "light", accent: "#ffff00", background: "#ffffff", highlight: null })
    expect(tokens.accent).not.toBe("#ffff00")
    expect(adjustments[0]).toMatchObject({ label: "Accent", from: "#ffff00", to: tokens.accent })
  })

  test("navy on a dark palette is lightened", () => {
    const { tokens, adjustments } = derivePalette({ mode: "dark", accent: "#000080", background: "#000000", highlight: null })
    expect(contrast(tokens.accent, tokens.surface)).toBeGreaterThanOrEqual(3)
    expect(adjustments[0].why).toContain("Lightened")
  })

  test("the background only tints: a light palette from black still has a light page", () => {
    const { tokens } = derivePalette({ mode: "light", accent: "#8c2433", background: "#000000", highlight: null })
    expect(contrast(tokens.surface, "#ffffff")).toBeLessThan(1.1)
    expect(contrast(tokens.text, tokens.surface)).toBeGreaterThan(7)
  })
})

describe("readPalette", () => {
  const good = { id: "a1b2-c3", name: "  Sea  ", mode: "light", accent: "#16697A", background: "#EDE7E3", highlight: null }

  test("accepts a stored palette and tidies the name", () => {
    expect(readPalette(good)).toEqual({ ...good, name: "Sea" } as never)
  })

  test("rejects anything that isn't exactly a palette", () => {
    expect(readPalette(null)).toBeNull()
    expect(readPalette({ ...good, accent: "red; background: url(https://example.com)" })).toBeNull()
    expect(readPalette({ ...good, highlight: "#12345" })).toBeNull()
    expect(readPalette({ ...good, mode: "sepia" })).toBeNull()
    expect(readPalette({ ...good, name: "   " })).toBeNull()
    expect(readPalette({ ...good, id: "../../x" })).toBeNull()
  })

  test("cuts very long names", () => {
    expect(readPalette({ ...good, name: "x".repeat(500) })?.name).toHaveLength(40)
  })
})
