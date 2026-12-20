/** The university themes (src/lib/themes.ts) keep every combination the app uses readable (WCAG AA) */
import { describe, expect, test } from "bun:test"
import { checksOf, type PaletteTokens } from "../src/lib/palette"
import { themes } from "../src/lib/themes"

// Built-in themes use the app's own status colours, so only the theme's base colours are checked here
const STATUS: Omit<PaletteTokens, "canvas" | "surface" | "text" | "accent" | "accentText" | "onAccent" | "ring"> = {
  success: "#000000", successSoft: "#ffffff", warning: "#000000", warningSoft: "#ffffff",
  danger: "#000000", dangerSoft: "#ffffff", info: "#000000", infoSoft: "#ffffff", onDanger: "#ffffff",
}
const BASE_CHECKS = 6

describe("university themes", () => {
  const universities = themes.filter(theme => theme.group === "university")

  test("there are ten, each with its own colours", () => {
    expect(universities).toHaveLength(10)
    for (const theme of universities) {
      expect(theme.tokens).toBeDefined()
      expect(theme.swatches).toHaveLength(5)
    }
  })

  for (const theme of universities) {
    test(`${theme.id} is readable`, () => {
      const checks = checksOf({ ...theme.tokens!, ...STATUS }).slice(0, BASE_CHECKS)
      for (const check of checks) expect({ check: check.label, ok: check.ratio >= check.needed }).toEqual({ check: check.label, ok: true })
    })
  }
})
