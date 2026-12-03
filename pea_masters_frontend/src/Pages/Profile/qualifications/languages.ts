import { msg } from "@/lib/i18n"

/** Proficiency levels for the Languages table (CEFR scale plus "Native"). `value` is what gets stored. */
export const LEVELS = [
  { value: "Native", label: msg("Native") },
  { value: "C2", label: msg("C2 · Proficient") },
  { value: "C1", label: msg("C1 · Advanced") },
  { value: "B2", label: msg("B2 · Upper-int.") },
  { value: "B1", label: msg("B1 · Intermediate") },
  { value: "A2", label: msg("A2 · Elementary") },
  { value: "A1", label: msg("A1 · Beginner") },
] as const

export const levelLabel = (value: string) => LEVELS.find(level => level.value === value)?.label ?? value

export const LANGUAGES = [
  msg("Georgian"), msg("English"), msg("Russian"), msg("German"), msg("French"),
  msg("Abkhaz"), msg("Arabic"), msg("Armenian"), msg("Azerbaijani"), msg("Bulgarian"), msg("Chinese"), msg("Czech"), msg("Danish"), msg("Dutch"), msg("Estonian"),
  msg("Finnish"), msg("Greek"), msg("Hebrew"), msg("Hindi"), msg("Hungarian"), msg("Italian"), msg("Japanese"), msg("Kazakh"), msg("Korean"), msg("Latin"),
  msg("Latvian"), msg("Lithuanian"), msg("Megrelian"), msg("Norwegian"), msg("Ossetian"), msg("Persian"), msg("Polish"), msg("Portuguese"), msg("Romanian"), msg("Serbian"),
  msg("Slovak"), msg("Spanish"), msg("Svan"), msg("Swedish"), msg("Turkish"), msg("Ukrainian"), msg("Other"),
]
