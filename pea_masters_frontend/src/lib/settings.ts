import type { Language } from "./language-context"
import { MAX_PALETTES, readPalette, type CustomPalette } from "./palette"
import { applyTheme, isKnownTheme, type ThemeId } from "./themes"

/** User preferences edited on /settings. Stored in the browser until the back end exists. */
export type NotificationEvent = "deadlines" | "statusChanges" | "adminComments" | "evaluationResults" | "systemUpdates"
export type NotificationChannel = "email" | "inApp"

export type Settings = {
  notifications: Record<NotificationEvent, Record<NotificationChannel, boolean>>
  reminderLeadDays: "1" | "3" | "7" | "14"
  digest: "off" | "daily" | "weekly"
  language: Language
  dateFormat: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD"
  timeZone: string
  reduceMotion: boolean
  /** Colour theme (Settings > Customization): a built-in one, or "custom:<id>" for one of this browser's palettes */
  theme: ThemeId | `custom:${string}`
  profileVisibility: "public" | "university" | "private"
  searchIndexing: boolean
}

export const defaultSettings: Settings = {
  notifications: {
    deadlines: { email: true, inApp: true },
    statusChanges: { email: true, inApp: true },
    adminComments: { email: true, inApp: true },
    evaluationResults: { email: true, inApp: true },
    systemUpdates: { email: false, inApp: true },
  },
  reminderLeadDays: "7",
  digest: "weekly",
  // The browser tests read the English texts
  language: import.meta.env?.VITE_DEFAULT_LANGUAGE === "EN" ? "EN" : "KA",
  dateFormat: "DD/MM/YYYY",
  timeZone: "Asia/Tbilisi",
  reduceMotion: false,
  theme: "light",
  profileVisibility: "public",
  searchIndexing: true,
}

const STORAGE_KEY = "pea.settings.v1"

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultSettings
    const stored = JSON.parse(raw) as Partial<Settings>
    const notifications = { ...defaultSettings.notifications }
    for (const key of Object.keys(notifications) as NotificationEvent[]) {
      notifications[key] = { ...notifications[key], ...stored.notifications?.[key] }
    }
    // A palette deleted (or storage edited by hand) falls back to the default theme
    const theme = isKnownTheme(stored.theme, loadPalettes()) ? stored.theme as Settings["theme"] : defaultSettings.theme
    return { ...defaultSettings, ...stored, notifications, theme }
  } catch {
    return defaultSettings
  }
}

const PALETTES_KEY = "pea.palettes.v1"

/** The palettes made in this browser (Settings > Customization). Only this browser has them; nobody else sees them. */
export function loadPalettes(): CustomPalette[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(PALETTES_KEY) ?? "[]")
    if (!Array.isArray(stored)) return []
    return stored.map(readPalette).filter((palette): palette is CustomPalette => palette !== null).slice(0, MAX_PALETTES)
  } catch {
    return []
  }
}

/** False when the browser won't store them (private mode, blocked site data): they then last for this visit only */
export function savePalettes(palettes: CustomPalette[]): boolean {
  try {
    window.localStorage.setItem(PALETTES_KEY, JSON.stringify(palettes))
    return true
  } catch {
    return false
  }
}

export function saveSettings(settings: Settings) {
  // TODO: send to the API once the back end exists
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage can be unavailable (private mode, blocked site data); settings then last for this visit only
  }
}

/** Settings that change how the whole app looks are applied to <html>. */
export function applyDisplaySettings(settings: Pick<Settings, "reduceMotion" | "theme">, palettes: CustomPalette[] = loadPalettes()) {
  document.documentElement.classList.toggle("reduce-motion", settings.reduceMotion)
  applyTheme(settings.theme, palettes)
}
