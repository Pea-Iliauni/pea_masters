/**
 * Colour themes for Settings > Customization.
 *
 * A theme gives seven base colours; index.css derives the app's whole neutral and brand colour scales from them
 * (:root[data-theme]), so every page, card, border and button follows. "light" is the original PEA palette and
 * sets nothing. Base colours were checked against WCAG AA (4.5:1) for body text, accent text, text on accent
 * buttons and muted text, on both cards and the page background.
 *
 * People can also make their own palettes from two or three colours (src/lib/palette.ts works out the base colours
 * and keeps them readable); those are saved in the browser and chosen as "custom:<id>".
 */
import { msg } from "./i18n/msg"
import { derivePalette, type CustomPalette, type PaletteInput, type PaletteTokens } from "./palette"

export type ThemeId = "light" | "dark" | "black-gold" | "autumn" | "twilight" | "monochrome-beach" | "earth" | "ocean" | "berry"

type ThemeTokens = {
  /** Page background behind the cards */
  canvas: string
  /** Cards, sidebar, top bar, dialogs */
  surface: string
  /** Body text */
  text: string
  /** Buttons, selected states */
  accent: string
  /** Accent coloured text: links, active menu items */
  accentText: string
  /** Text on accent buttons */
  onAccent: string
  /** Focus rings and secondary highlights */
  ring: string
}

export type Theme = {
  id: ThemeId
  name: string
  description: string
  mode: "light" | "dark"
  swatches: { name: string; hex: string }[]
  tokens?: ThemeTokens
}

export const themes: Theme[] = [
  {
    id: "light",
    name: msg("PEA Light"),
    description: msg("The original look: university burgundy on soft white."),
    mode: "light",
    swatches: [
      { name: msg("Burgundy"), hex: "#8C2433" }, { name: msg("Rose"), hex: "#A63446" }, { name: msg("Blush"), hex: "#F5E1E4" },
      { name: msg("Soft white"), hex: "#F7F5F5" }, { name: msg("Ink"), hex: "#1E1A1B" },
    ],
  },
  {
    id: "dark",
    name: msg("PEA Dark"),
    description: msg("The same burgundy, easy on the eyes in low light."),
    mode: "dark",
    swatches: [
      { name: msg("Night"), hex: "#161314" }, { name: msg("Charcoal"), hex: "#211C1D" }, { name: msg("Rose"), hex: "#C4475B" },
      { name: msg("Pink"), hex: "#F08A9B" }, { name: msg("Pale grey"), hex: "#F2EEEE" },
    ],
    tokens: { canvas: "#161314", surface: "#211c1d", text: "#f2eeee", accent: "#c4475b", accentText: "#f08a9b", onAccent: "#ffffff", ring: "#e06a7d" },
  },
  {
    id: "black-gold",
    name: msg("Black & Gold Elegance"),
    description: msg("Black and Prussian blue lit by vivid orange: sophisticated, bold and formal."),
    mode: "dark",
    swatches: [
      { name: msg("Black"), hex: "#000000" }, { name: msg("Prussian Blue"), hex: "#14213D" }, { name: msg("Orange"), hex: "#FCA311" },
      { name: msg("Alabaster Grey"), hex: "#E5E5E5" }, { name: msg("White"), hex: "#FFFFFF" },
    ],
    tokens: { canvas: "#000000", surface: "#14213d", text: "#e5e5e5", accent: "#fca311", accentText: "#fca311", onAccent: "#000000", ring: "#fca311" },
  },
  {
    id: "autumn",
    name: msg("Warm Autumn Glow"),
    description: msg("Deep crimson, molten amber, blazing orange, honey gold and soft ivory blend for fiery autumn warmth."),
    mode: "light",
    swatches: [
      { name: msg("Deep Space Blue"), hex: "#003049" }, { name: msg("Flag Red"), hex: "#D62828" }, { name: msg("Princeton Orange"), hex: "#F77F00" },
      { name: msg("Sunflower Gold"), hex: "#FCBF49" }, { name: msg("Vanilla Custard"), hex: "#EAE2B7" },
    ],
    tokens: { canvas: "#f5f1dc", surface: "#fffdf6", text: "#003049", accent: "#d62828", accentText: "#b3201f", onAccent: "#ffffff", ring: "#f77f00" },
  },
  {
    id: "twilight",
    name: msg("Golden Twilight"),
    description: msg("Midnight navy and sapphire set off sparkling yellows, capturing the intrigue of nightfall’s gold."),
    mode: "dark",
    swatches: [
      { name: msg("Ink Black"), hex: "#000814" }, { name: msg("Prussian Blue"), hex: "#001D3D" }, { name: msg("Oxford Navy"), hex: "#003566" },
      { name: msg("School Bus Yellow"), hex: "#FFC300" }, { name: msg("Gold"), hex: "#FFD60A" },
    ],
    tokens: { canvas: "#000814", surface: "#001d3d", text: "#eef2f8", accent: "#ffc300", accentText: "#ffd60a", onAccent: "#000814", ring: "#ffc300" },
  },
  {
    id: "monochrome-beach",
    name: msg("Monochrome Beach"),
    description: msg("Slate grey, teal and ivory blend seamlessly for a crisp, understated and sophisticated look."),
    mode: "light",
    swatches: [
      { name: msg("Graphite"), hex: "#353535" }, { name: msg("Stormy Teal"), hex: "#3C6E71" }, { name: msg("White"), hex: "#FFFFFF" },
      { name: msg("Dust Grey"), hex: "#D9D9D9" }, { name: msg("Yale Blue"), hex: "#284B63" },
    ],
    tokens: { canvas: "#f2f2f2", surface: "#ffffff", text: "#353535", accent: "#3c6e71", accentText: "#284b63", onAccent: "#ffffff", ring: "#3c6e71" },
  },
  {
    id: "earth",
    name: msg("Neutral Earth Tones"),
    description: msg("Rich charcoals, wheat, soft tan, bone white and muted brown express chic, subtle sophistication."),
    mode: "light",
    swatches: [
      { name: msg("Black"), hex: "#0A0908" }, { name: msg("Jet Black"), hex: "#22333B" }, { name: msg("Soft Linen"), hex: "#EAE0D5" },
      { name: msg("Tan"), hex: "#C6AC8F" }, { name: msg("Stone Brown"), hex: "#5E503F" },
    ],
    tokens: { canvas: "#eee6dc", surface: "#faf6f1", text: "#0a0908", accent: "#5e503f", accentText: "#5e503f", onAccent: "#ffffff", ring: "#22333b" },
  },
  {
    id: "ocean",
    name: msg("Ocean Breeze"),
    description: msg("Deep teal, sky blue, soft grey, warm sand and bold orange evoke coastal energy."),
    mode: "light",
    swatches: [
      { name: msg("Stormy Teal"), hex: "#16697A" }, { name: msg("Pacific Blue"), hex: "#489FB5" }, { name: msg("Sky Blue"), hex: "#82C0CC" },
      { name: msg("Alabaster Grey"), hex: "#EDE7E3" }, { name: msg("Amber Glow"), hex: "#FFA62B" },
    ],
    tokens: { canvas: "#f4f0ed", surface: "#ffffff", text: "#0e3a44", accent: "#16697a", accentText: "#16697a", onAccent: "#ffffff", ring: "#489fb5" },
  },
  {
    id: "berry",
    name: msg("Bold Berry"),
    description: msg("Caramel, blush, berry velvet and deepest violet exude playful boldness with a magnetic charm."),
    mode: "light",
    swatches: [
      { name: msg("Soft Apricot"), hex: "#F9DBBD" }, { name: msg("Cotton Candy"), hex: "#FFA5AB" }, { name: msg("Blush Rose"), hex: "#DA627D" },
      { name: msg("Cherry Rose"), hex: "#A53860" }, { name: msg("Crimson Violet"), hex: "#450920" },
    ],
    tokens: { canvas: "#fcefe3", surface: "#fffaf5", text: "#450920", accent: "#a53860", accentText: "#a53860", onAccent: "#ffffff", ring: "#da627d" },
  },
]

export const isThemeId = (value: unknown): value is ThemeId => themes.some(theme => theme.id === value)

/** A palette someone made (src/lib/palette.ts) is chosen as "custom:<its id>" */
export const CUSTOM_PREFIX = "custom:"
export const customThemeId = (palette: Pick<CustomPalette, "id">) => `${CUSTOM_PREFIX}${palette.id}`
export const findCustom = (id: string, palettes: CustomPalette[]) =>
  id.startsWith(CUSTOM_PREFIX) ? palettes.find(palette => customThemeId(palette) === id) : undefined

/** The theme ids that exist: the built-in themes and this browser's own palettes */
export const isKnownTheme = (value: unknown, palettes: CustomPalette[]): value is string =>
  isThemeId(value) || (typeof value === "string" && findCustom(value, palettes) !== undefined)

const tokenVars: Record<keyof PaletteTokens, string> = {
  canvas: "--t-canvas", surface: "--t-surface", text: "--t-text", accent: "--t-accent",
  accentText: "--t-accent-text", onAccent: "--t-on-accent", ring: "--t-ring",
  // Custom palettes only: status colours worked out for their background (index.css, [data-theme="custom"])
  success: "--t-success", successSoft: "--t-success-soft", warning: "--t-warning", warningSoft: "--t-warning-soft",
  danger: "--t-danger", dangerSoft: "--t-danger-soft", info: "--t-info", infoSoft: "--t-info-soft",
  onDanger: "--t-on-danger",
}

/** Puts base colours on <html>; index.css builds the colour scales from them */
function setTokens(tokens: Partial<PaletteTokens> | undefined, id: string, mode: "light" | "dark") {
  const root = document.documentElement
  for (const name of Object.values(tokenVars)) root.style.removeProperty(name)
  if (!tokens) {
    root.removeAttribute("data-theme")
    root.removeAttribute("data-theme-mode")
    return
  }
  for (const [key, value] of Object.entries(tokens) as [keyof PaletteTokens, string][]) root.style.setProperty(tokenVars[key], value)
  root.setAttribute("data-theme", id)
  root.setAttribute("data-theme-mode", mode)
}

/** Shows a palette that isn't saved yet (the palette editor's live preview) */
export function applyPalette(input: PaletteInput) {
  setTokens(derivePalette(input).tokens, "custom", input.mode)
}

/** A built-in theme, or one of this browser's palettes; anything unknown falls back to PEA Light */
export function applyTheme(id: string, palettes: CustomPalette[] = []) {
  const custom = findCustom(id, palettes)
  if (custom) return applyPalette(custom)
  const theme = themes.find(item => item.id === id) ?? themes[0]
  setTokens(theme.tokens, theme.id, theme.mode)
}
