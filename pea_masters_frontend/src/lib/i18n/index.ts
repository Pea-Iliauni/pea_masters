/**
 * The site in Georgian. English stays in the code: `t("Open form")` shows it, or its Georgian from the dictionary.
 *
 *   const t = useT()
 *   t("{n} days left", { n })     what changes goes in braces, so a sentence is translated as a whole
 *   msg("Dashboard")              marks a text kept in a list or table, which is shown later with t(item.label)
 *
 * The server's messages (ka-server.ts) come through t() too. A text without Georgian stays English. tests/i18n.test.ts finds texts that were left out.
 */
import { useLanguage, type Language } from "../language-context"
import { serverMessage } from "./ka-server"
import { STATISTICS } from "./ka-statistics"
import { SHELL } from "./ka-shell"
import { HOME } from "./ka-home"
import { EVALUATION, ISU_FORM } from "./ka-evaluation"
import { PROFILE } from "./ka-profile"
import { CV } from "./ka-cv"
import { SETTINGS } from "./ka-settings"
import { PRIVACY } from "./ka-privacy"
import { PEOPLE } from "./ka-people"
import { REVIEWS } from "./ka-reviews"
import { ASSISTANT } from "./ka-assistant"

export const KA: Record<string, string> = { ...SHELL, ...HOME, ...EVALUATION, ...ISU_FORM, ...PROFILE, ...CV, ...SETTINGS, ...PRIVACY, ...PEOPLE, ...REVIEWS, ...STATISTICS, ...ASSISTANT }

export type T = (text: string, values?: Record<string, string | number>) => string

const fill = (text: string, values?: Record<string, string | number>) =>
  values ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole)) : text

const translators: Record<Language, T> = {
  EN: fill,
  KA: (text, values) => fill(Object.hasOwn(KA, text) ? KA[text] : values ? text : serverMessage(text), values),
}

export const translator = (language: Language): T => translators[language]

export function useT(): T {
  return translators[useLanguage().language]
}

export { msg } from "./msg"
