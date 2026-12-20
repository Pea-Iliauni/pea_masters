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
  | "tsu" | "gtu" | "tsmu" | "atsu" | "bsu" | "kiu" | "ssu" | "gsu" | "tesau" | "sjsu"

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
  /** University themes are listed in their own group */
  group?: "university"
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
  // University themes: each university's colours, kept readable (tests/themes.test.ts). Ilia State University's is
  // PEA Light above.
  {
    id: "tsu",
    name: msg("Tbilisi State University"),
    description: msg("Royal blue and gold."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Royal blue"), hex: "#0066B2" }, { name: msg("Gold"), hex: "#DCAF6C" }, { name: msg("Pale blue"), hex: "#DDECF7" },
      { name: msg("Ice white"), hex: "#F7FAFD" }, { name: msg("Navy"), hex: "#102B43" },
    ],
    tokens: { canvas: "#e9f6ff", surface: "#fcfeff", text: "#102b43", accent: "#0063ad", accentText: "#0063ad", onAccent: "#ffffff", ring: "#af8440" },
  },
  {
    id: "gtu",
    name: msg("Georgian Technical University"),
    description: msg("Violet and steel grey."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Violet"), hex: "#7650FF" }, { name: msg("Steel grey"), hex: "#878099" }, { name: msg("Lavender"), hex: "#EDEBF5" },
      { name: msg("Ghost white"), hex: "#FAF8FF" }, { name: msg("Graphite"), hex: "#2C2932" },
    ],
    tokens: { canvas: "#f4f2fc", surface: "#fdfdff", text: "#2c2932", accent: "#693ded", accentText: "#693ded", onAccent: "#ffffff", ring: "#878099" },
  },
  {
    id: "tsmu",
    name: msg("Tbilisi State Medical University"),
    description: msg("Steel blue and coral."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Steel blue"), hex: "#2C5275" }, { name: msg("Coral"), hex: "#E06459" }, { name: msg("Pale blue"), hex: "#E2EDF5" },
      { name: msg("Ice white"), hex: "#F7FAFC" }, { name: msg("Deep navy"), hex: "#152534" },
    ],
    tokens: { canvas: "#eaf5fd", surface: "#fcfeff", text: "#152534", accent: "#2c5275", accentText: "#2c5275", onAccent: "#ffffff", ring: "#e06459" },
  },
  {
    id: "atsu",
    name: msg("Akaki Tsereteli State University"),
    description: msg("Academic red and grey."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Academic red"), hex: "#8B090B" }, { name: msg("Grey"), hex: "#707070" }, { name: msg("Blush"), hex: "#F2DEDE" },
      { name: msg("Soft white"), hex: "#FAF7F5" }, { name: msg("Ink"), hex: "#292525" },
    ],
    tokens: { canvas: "#ffefef", surface: "#fffdfd", text: "#292525", accent: "#8b090b", accentText: "#8b090b", onAccent: "#ffffff", ring: "#707070" },
  },
  {
    id: "bsu",
    name: msg("Batumi Shota Rustaveli State University"),
    description: msg("Coastal blue."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Sea blue"), hex: "#0098DA" }, { name: msg("Lagoon"), hex: "#39B3D7" }, { name: msg("Pale aqua"), hex: "#DDF3FC" },
      { name: msg("Foam white"), hex: "#F5FBFE" }, { name: msg("Deep navy"), hex: "#010066" },
    ],
    tokens: { canvas: "#e4f7ff", surface: "#fbfeff", text: "#010066", accent: "#006999", accentText: "#006999", onAccent: "#ffffff", ring: "#0097b9" },
  },
  {
    id: "kiu",
    name: msg("Kutaisi International University"),
    description: msg("Modern academic blue."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Academic blue"), hex: "#183C6D" }, { name: msg("Bright blue"), hex: "#3B77B4" }, { name: msg("Pale blue"), hex: "#DCE9F6" },
      { name: msg("Ice white"), hex: "#F6F9FC" }, { name: msg("Navy"), hex: "#142842" },
    ],
    tokens: { canvas: "#ebf5ff", surface: "#fcfeff", text: "#142842", accent: "#183c6d", accentText: "#183c6d", onAccent: "#ffffff", ring: "#3b77b4" },
  },
  {
    id: "ssu",
    name: msg("Sokhumi State University"),
    description: msg("Blue and heraldic gold."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Blue"), hex: "#126DAA" }, { name: msg("Heraldic gold"), hex: "#E6B94C" }, { name: msg("Cream"), hex: "#F9EBC9" },
      { name: msg("Ivory"), hex: "#FBFAF5" }, { name: msg("Indigo"), hex: "#303776" },
    ],
    tokens: { canvas: "#fcf3dd", surface: "#fffdf9", text: "#303776", accent: "#0567a4", accentText: "#0567a4", onAccent: "#ffffff", ring: "#ae8400" },
  },
  {
    id: "gsu",
    name: msg("Gori State University"),
    description: msg("Navy and antique gold."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Navy"), hex: "#142B62" }, { name: msg("Antique gold"), hex: "#CEB877" }, { name: msg("Pale gold"), hex: "#F7E8B4" },
      { name: msg("Ivory"), hex: "#FBF9F1" }, { name: msg("Midnight"), hex: "#101D3B" },
    ],
    tokens: { canvas: "#faf4dd", surface: "#fffdf7", text: "#101d3b", accent: "#142b62", accentText: "#142b62", onAccent: "#ffffff", ring: "#9f8949" },
  },
  {
    id: "tesau",
    name: msg("Telavi State University"),
    description: msg("Maroon and champagne."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Maroon"), hex: "#761324" }, { name: msg("Champagne"), hex: "#D6B875" }, { name: msg("Sand"), hex: "#F4E7C9" },
      { name: msg("Ivory"), hex: "#FBF8F1" }, { name: msg("Dark wine"), hex: "#351A22" },
    ],
    tokens: { canvas: "#fcf3dd", surface: "#fffdf9", text: "#351a22", accent: "#761324", accentText: "#761324", onAccent: "#ffffff", ring: "#a38644" },
  },
  {
    id: "sjsu",
    name: msg("Samtskhe-Javakheti State University"),
    description: msg("Mountain blue and gold."),
    mode: "light",
    group: "university",
    swatches: [
      { name: msg("Mountain blue"), hex: "#3185AA" }, { name: msg("Gold"), hex: "#E4C77A" }, { name: msg("Glacier blue"), hex: "#B0DFEA" },
      { name: msg("Snow white"), hex: "#F3FAFC" }, { name: msg("Deep blue"), hex: "#163F59" },
    ],
    tokens: { canvas: "#dff9ff", surface: "#fafeff", text: "#163f59", accent: "#076a8e", accentText: "#076a8e", onAccent: "#ffffff", ring: "#a4883b" },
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
