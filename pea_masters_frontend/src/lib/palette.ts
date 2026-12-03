/**
 * Palettes people make themselves (Settings > Customization > Your palettes).
 *
 * A person picks two or three colours: an accent, a background colour and, if they like, a highlight. PEA turns
 * them into the base colours of a theme (src/lib/themes.ts) and makes every combination the app uses readable:
 * - the background colour only sets the tint; PEA sets how light (or dark) the page, cards and text are, so body
 *   text, secondary text and the status colours always stay readable;
 * - the accent, the link colour, the highlight and the status colours keep their hue but are made darker (light
 *   palettes) or lighter (dark palettes) until they reach WCAG AA contrast: 4.5:1 for text, 3:1 for the accent and
 *   the focus ring against the page.
 * Every check is listed for the person (checksOf), and what PEA changed is said, never done silently.
 *
 * Colours are mixed in Oklab, like the CSS that builds the colour scales (color-mix(in oklab, ...) in index.css),
 * so the checks here are made on the colours the browser will show.
 */import { msg } from "./i18n/msg"

export type PaletteMode = "light" | "dark"

/** What a person picks */
export type PaletteInput = {
  mode: PaletteMode
  /** Buttons, links, selected items (#rrggbb) */
  accent: string
  /** Tints the page and the cards (#rrggbb) */
  background: string
  /** Focus rings and secondary highlights; null: the accent */
  highlight: string | null
}

/** A palette saved in this browser */
export type CustomPalette = PaletteInput & { id: string; name: string }

/** The base colours a palette gives the app (the --t-* variables, see index.css) */
export type PaletteTokens = {
  canvas: string
  surface: string
  text: string
  accent: string
  accentText: string
  onAccent: string
  ring: string
  success: string
  successSoft: string
  warning: string
  warningSoft: string
  danger: string
  dangerSoft: string
  info: string
  infoSoft: string
  /** Text on filled delete buttons, whose background is the danger colour */
  onDanger: string
}

export type PaletteCheck = { label: string; ratio: number; needed: number }

/** A colour PEA had to change to keep text readable */
export type PaletteAdjustment = { label: string; from: string; to: string; why: string }

export type DerivedPalette = { tokens: PaletteTokens; checks: PaletteCheck[]; adjustments: PaletteAdjustment[] }

/** WCAG AA. The targets are met with a small margin, so rounding in the browser can't tip a pair below them. */
export const TEXT_CONTRAST = 4.5
export const UI_CONTRAST = 3
const MARGIN = 0.05

const HEX = /^#[0-9a-f]{6}$/i
export const isHex = (value: unknown): value is string => typeof value === "string" && HEX.test(value)

/* ---------- Colour maths ---------- */

type Rgb = [number, number, number] // sRGB, 0..1
type Lab = [number, number, number] // Oklab
type Lch = [number, number, number] // Oklch: lightness 0..1, chroma, hue in degrees

function parse(hex: string): Rgb {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb
}

function format(rgb: Rgb): string {
  return "#" + rgb.map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("")
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.sign(c) * Math.abs(c) ** (1 / 2.4) - 0.055)

/** WCAG relative luminance */
export function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio, 1 to 21 */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function toOklab(hex: string): Lab {
  const [r, g, b] = parse(hex).map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** sRGB, possibly outside 0..1 when the colour is out of gamut */
function fromOklab([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(fromLinear) as Rgb
}

function toOklch(hex: string): Lch {
  const [L, a, b] = toOklab(hex)
  const hue = (Math.atan2(b, a) * 180) / Math.PI
  return [L, Math.hypot(a, b), hue < 0 ? hue + 360 : hue]
}

const inGamut = (rgb: Rgb) => rgb.every(c => c >= -0.0005 && c <= 1.0005)

/** An Oklch colour as #rrggbb; if the screen can't show it, the chroma is reduced until it can (hue kept) */
function fromOklch([L, C, h]: Lch): string {
  const lightness = Math.min(1, Math.max(0, L))
  const at = (chroma: number) => fromOklab([lightness, chroma * Math.cos((h * Math.PI) / 180), chroma * Math.sin((h * Math.PI) / 180)])
  if (inGamut(at(C))) return format(at(C))
  let low = 0
  let high = C
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2
    if (inGamut(at(mid))) low = mid
    else high = mid
  }
  return format(at(low))
}

/** Like CSS color-mix(in oklab, a weight, b) */
export function mix(a: string, b: string, weight: number): string {
  const [x, y] = [toOklab(a), toOklab(b)]
  return format(fromOklab(x.map((v, i) => v * weight + y[i] * (1 - weight)) as Lab))
}

/**
 * The colour itself if it passes, or the nearest colour of the same hue that does, found by making it darker
 * (direction -1) or lighter (+1) step by step. Black or white, which pass everything here, are the last resort.
 */
function nearestPassing(hex: string, passes: (candidate: string) => boolean, direction: -1 | 1): string {
  if (passes(hex)) return hex
  const [L, C, h] = toOklch(hex)
  for (let step = 1; step <= 100; step++) {
    const lightness = L + direction * step * 0.01
    if (lightness < 0 || lightness > 1) break
    const candidate = fromOklch([lightness, C, h])
    if (passes(candidate)) return candidate
  }
  return direction < 0 ? "#000000" : "#ffffff"
}

const atLeast = (needed: number) => (ratio: number) => ratio >= needed + MARGIN

/* ---------- From picked colours to a theme ---------- */

/** How light the page, cards and text are, by mode; the picked background only gives the tint (up to the chroma). */
const SURFACES = {
  light: { canvas: [0.965, 0.03], surface: [0.995, 0.012], text: [0.24, 0.035] },
  dark: { canvas: [0.16, 0.035], surface: [0.22, 0.045], text: [0.95, 0.012] },
} as const

/** The app's status colours (index.css): light palettes darken them, dark palettes start from the light variants */
const STATUS = {
  success: { light: "#1E7A4C", dark: "#6FD19C", base: "#1E7A4C" },
  warning: { light: "#955C0A", dark: "#F2B95A", base: "#A8680B" },
  danger: { light: "#B42B2B", dark: "#F08080", base: "#B42B2B" },
  info: { light: "#2A62A8", dark: "#8AB8F2", base: "#2A62A8" },
} as const

export function derivePalette(picked: PaletteInput): DerivedPalette {
  const input = { ...picked, accent: picked.accent.toLowerCase(), background: picked.background.toLowerCase(),
    highlight: picked.highlight?.toLowerCase() ?? null }
  const { mode } = input
  const away = mode === "light" ? -1 : 1 // darker on light palettes, lighter on dark ones
  const [, bgChroma, bgHue] = toOklch(input.background)
  const tinted = ([lightness, maxChroma]: readonly [number, number]) =>
    fromOklch([lightness, bgChroma < 0.005 ? 0 : Math.min(bgChroma, maxChroma), bgHue])

  const level = SURFACES[mode]
  const canvas = tinted(level.canvas)
  const surface = tinted(level.surface)
  let text = tinted(level.text)
  // Secondary text is 72% text on the surface (--color-neutral-500); push the text further out if that isn't enough
  const muted = () => mix(text, surface, 0.72)
  for (let i = 0; i < 10 && !(atLeast(TEXT_CONTRAST)(contrast(muted(), surface)) && atLeast(TEXT_CONTRAST)(contrast(muted(), canvas))); i++) {
    const [L, C, h] = toOklch(text)
    text = fromOklch([L + away * 0.03, C, h])
  }

  // Text on accent buttons: white or the palette's darkest colour, whichever reads better
  const darkest = mode === "light" ? text : canvas
  const onAccentFor = (accent: string) => (contrast(accent, "#ffffff") >= contrast(accent, darkest) ? "#ffffff" : darkest)
  // The app also writes text in the accent (--primary: active menu items, text buttons, selected marks), on cards,
  // the page and the accent's own pale tints (selected rows), so the accent must read as text there too
  const tintsOf = (colour: string) => [mix(colour, surface, 0.1), mix(colour, surface, 0.18)]
  const readsAsText = (colour: string, tints: string[]) =>
    [surface, canvas, ...tints].every(behind => atLeast(TEXT_CONTRAST)(contrast(colour, behind)))
  const accent = nearestPassing(input.accent, candidate =>
    readsAsText(candidate, tintsOf(candidate)) && atLeast(TEXT_CONTRAST)(contrast(candidate, onAccentFor(candidate))), away)
  const onAccent = onAccentFor(accent)

  // Links and active menu items (--color-brand-700) on the same backgrounds; the accent itself usually passes
  const accentTints = tintsOf(accent)
  const accentText = nearestPassing(accent, candidate => readsAsText(candidate, accentTints), away)

  const ring = nearestPassing(input.highlight ?? accent, candidate =>
    atLeast(UI_CONTRAST)(contrast(candidate, surface)) && atLeast(UI_CONTRAST)(contrast(candidate, canvas)), away)

  // Status colours: text on cards, the page and their own soft background (badges, banners). The danger colour is
  // also the app's --destructive: error text, and the background of filled delete buttons, whose text is onDanger.
  const onDanger = mode === "light" ? "#ffffff" : canvas
  const status = Object.fromEntries(Object.entries(STATUS).map(([name, colours]) => {
    const soft = mix(colours.base, surface, mode === "light" ? 0.12 : 0.3)
    const behind = [surface, canvas, soft, ...(name === "danger" ? [onDanger] : [])]
    const strong = nearestPassing(colours[mode], candidate =>
      behind.every(colour => atLeast(TEXT_CONTRAST)(contrast(candidate, colour))), away)
    return [name, { strong, soft }]
  })) as Record<keyof typeof STATUS, { strong: string; soft: string }>

  const tokens: PaletteTokens = {
    canvas, surface, text, accent, accentText, onAccent, ring,
    success: status.success.strong, successSoft: status.success.soft,
    warning: status.warning.strong, warningSoft: status.warning.soft,
    danger: status.danger.strong, dangerSoft: status.danger.soft,
    info: status.info.strong, infoSoft: status.info.soft,
    onDanger,
  }

  const adjustments: PaletteAdjustment[] = []
  if (accent !== input.accent) {
    adjustments.push({ label: msg("Accent"), from: input.accent, to: accent,
      why: away < 0 ? msg("Darkened so it reads as text on the page and button text on it stays readable.") : msg("Lightened so it reads as text on the page and button text on it stays readable.") })
  }
  if (accentText !== accent) {
    adjustments.push({ label: msg("Links"), from: accent, to: accentText,
      why: away < 0 ? msg("Links and active menu items use a darker shade of the accent, so they read as text.") : msg("Links and active menu items use a lighter shade of the accent, so they read as text.") })
  }
  if (input.highlight && ring !== input.highlight) {
    adjustments.push({ label: msg("Highlight"), from: input.highlight, to: ring,
      why: away < 0 ? msg("Darkened so focus rings stay visible on the page.") : msg("Lightened so focus rings stay visible on the page.") })
  }

  return { tokens, checks: checksOf(tokens), adjustments }
}

/** The combinations the app uses, with their contrast */
export function checksOf(t: PaletteTokens): PaletteCheck[] {
  const muted = mix(t.text, t.surface, 0.72)
  const worst = (pairs: [string, string][]) => Math.min(...pairs.map(([a, b]) => contrast(a, b)))
  const statusPairs = (["success", "warning", "danger", "info"] as const).flatMap(name => {
    const strong = t[name]
    const soft = t[`${name}Soft`]
    return [[strong, t.surface], [strong, t.canvas], [strong, soft]] as [string, string][]
  })
  return [
    { label: msg("Text on cards and the page"), ratio: worst([[t.text, t.surface], [t.text, t.canvas]]), needed: TEXT_CONTRAST },
    { label: msg("Secondary text"), ratio: worst([[muted, t.surface], [muted, t.canvas]]), needed: TEXT_CONTRAST },
    { label: msg("Button text on the accent"), ratio: contrast(t.onAccent, t.accent), needed: TEXT_CONTRAST },
    { label: msg("Accent as text, and against the page"), ratio: worst([[t.accent, t.surface], [t.accent, t.canvas],
      [t.accent, mix(t.accent, t.surface, 0.1)], [t.accent, mix(t.accent, t.surface, 0.18)]]), needed: TEXT_CONTRAST },
    { label: msg("Links and active menu items"), ratio: worst([[t.accentText, t.surface], [t.accentText, t.canvas],
      [t.accentText, mix(t.accent, t.surface, 0.1)], [t.accentText, mix(t.accent, t.surface, 0.18)]]), needed: TEXT_CONTRAST },
    { label: msg("Focus ring"), ratio: worst([[t.ring, t.surface], [t.ring, t.canvas]]), needed: UI_CONTRAST },
    { label: msg("Success, warning, error and info messages"), ratio: worst(statusPairs), needed: TEXT_CONTRAST },
    { label: msg("Delete buttons"), ratio: contrast(t.onDanger, t.danger), needed: TEXT_CONTRAST },
  ]
}

/* ---------- Saved palettes ---------- */

export const MAX_PALETTES = 12
export const MAX_NAME = 40
const ID = /^[a-z0-9-]{1,64}$/i

/** A stored palette, checked field by field (anything else in browser storage is ignored) */
export function readPalette(value: unknown): CustomPalette | null {
  if (typeof value !== "object" || value === null) return null
  const item = value as Record<string, unknown>
  const name = typeof item.name === "string" ? item.name.trim().slice(0, MAX_NAME) : ""
  if (typeof item.id !== "string" || !ID.test(item.id) || !name) return null
  if (item.mode !== "light" && item.mode !== "dark") return null
  if (!isHex(item.accent) || !isHex(item.background)) return null
  if (item.highlight !== null && !isHex(item.highlight)) return null
  return { id: item.id, name, mode: item.mode, accent: item.accent, background: item.background, highlight: item.highlight }
}
