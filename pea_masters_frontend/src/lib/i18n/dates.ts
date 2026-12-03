/** Dates in both languages. The Georgian months are written out here because Chrome has no Georgian dates of its own. */
import type { Language } from "../language-context"

export const MONTHS_KA = ["იან.", "თებ.", "მარ.", "აპრ.", "მაი", "ივნ.", "ივლ.", "აგვ.", "სექ.", "ოქტ.", "ნოე.", "დეკ."]

/** "1 Sep, 14:30", "1 სექ. 14:30" */
export function shortDateTime(date: Date, language: Language) {
  const time = { hour: "2-digit", minute: "2-digit" } as const
  if (language === "KA") return `${shortDate(date, language, false)} ${date.toLocaleTimeString("en-GB", time)}`
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", ...time })
}

/** "1 Sep 2026", "1 სექ. 2026" */
export function shortDate(date: Date, language: Language, withYear = true) {
  if (language === "KA") return `${date.getDate()} ${MONTHS_KA[date.getMonth()]}${withYear ? ` ${date.getFullYear()}` : ""}`
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) })
}
