import type { T } from "@/lib/i18n"
import type { EvaluationFormDetail, FormInput, FormItem, FormPart, Localized } from "@/lib/evaluations"

/*
 * The form editor works on a draft: the same shape as the server's form, except that numbers are kept as the text
 * typed into their fields (so "" means "no limit" and a half-typed "1." isn't lost). toInput turns it back.
 */

export type DraftItem = Omit<FormItem, "points" | "max_points" | "max_entries" | "variable_points" | "parent" | "description" | "default_text"> & {
  points: string
  max_points: string
  max_entries: string
  /** Entries state their own points; `rule` explains how */
  variable: boolean
  rule: string
  /** On a sub-item: the item it belongs to (one level only). An item with sub-items is a heading. */
  parent: string | null
  description: Localized
  /** What a new entry starts with */
  default_text: Localized
}

export type DraftPart = Omit<FormPart, "min" | "cap" | "items"> & { min: string; cap: string; items: DraftItem[] }

export type Draft = { name: Localized; description: string; total_minimum: string; parts: DraftPart[] }

/** Limits the server checks too (app/evaluations.py) */
export const LIMITS = { parts: 20, items: 200, text: 300, long: 1000, description: 2000, itemDescription: 2000, points: 1000, maxPoints: 10000, entries: 100 }

const text = (value: number | null) => (value === null ? "" : String(value))

/** Ids only need to be unique inside the form; lower-case letters, digits and dashes, as the server expects */
function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

export function newItem(): DraftItem {
  return {
    id: newId("item"), code: "", name: { en: "", ka: "" }, points: "", max_points: "", max_entries: "",
    variable: false, rule: "", hint: "", icon: "imgIconFile1", parent: null, description: { en: "", ka: "" },
    default_text: { en: "", ka: "" },
  }
}

/** The ids of items that have sub-items (headings) */
export const headingIds = (items: DraftItem[]) => new Set(items.map(item => item.parent).filter((id): id is string => Boolean(id)))

export const subItemsOf = (items: DraftItem[], id: string) => items.filter(item => item.parent === id)

/** Top-level items, each followed by its sub-items: the order the form is saved and shown in */
export function inOrder(items: DraftItem[]): DraftItem[] {
  return items.filter(item => !item.parent).flatMap(item => [item, ...subItemsOf(items, item.id)])
}

/** Moves an item one place among its siblings (a top-level item takes its sub-items with it) */
export function moveItem(items: DraftItem[], id: string, by: -1 | 1): DraftItem[] {
  const item = items.find(other => other.id === id)
  if (!item) return items
  const siblings = items.filter(other => other.parent === item.parent)
  const from = siblings.indexOf(item)
  const to = from + by
  if (to < 0 || to >= siblings.length) return items
  const reordered = [...siblings]
  reordered.splice(from, 1)
  reordered.splice(to, 0, item)
  if (item.parent) {
    const others = items.filter(other => other.parent !== item.parent)
    return inOrder([...others, ...reordered])
  }
  return reordered.flatMap(top => [top, ...subItemsOf(items, top.id)])
}

/** Removes an item and its sub-items */
export const removeItem = (items: DraftItem[], id: string) => items.filter(item => item.id !== id && item.parent !== id)

export function newPart(numeral = ""): DraftPart {
  return { id: newId("part"), numeral, name: { en: "", ka: "" }, rule: "", min: "", cap: "", items: [newItem()] }
}

export function blankDraft(): Draft {
  const part = newPart("I")
  part.items[0].code = "1.1"
  return { name: { en: "", ka: "" }, description: "", total_minimum: "", parts: [part] }
}

export function toDraft(form: Pick<EvaluationFormDetail, "name" | "description" | "structure">): Draft {
  return {
    name: { ...form.name },
    description: form.description,
    total_minimum: text(form.structure.total_minimum),
    parts: form.structure.parts.map(part => ({
      ...part,
      name: { ...part.name },
      min: text(part.min),
      cap: text(part.cap),
      items: part.items.map(item => ({
        ...item,
        name: { ...item.name },
        points: text(item.points),
        max_points: text(item.max_points),
        max_entries: text(item.max_entries),
        variable: item.variable_points !== null,
        rule: item.variable_points ?? "",
        parent: item.parent ?? null,
        description: { en: item.description?.en ?? "", ka: item.description?.ka ?? "" },
        default_text: { en: item.default_text?.en ?? "", ka: item.default_text?.ka ?? "" },
      })),
    })),
  }
}

const number = (value: string) => (value.trim() === "" ? null : Number(value))
const tidy = (value: string) => value.trim().replace(/\s+/g, " ")

export function toInput(draft: Draft): FormInput {
  return {
    name: { en: tidy(draft.name.en), ka: tidy(draft.name.ka) },
    description: draft.description.trim(),
    structure: {
      version: 1,
      total_minimum: number(draft.total_minimum),
      parts: draft.parts.map(part => ({
        id: part.id, numeral: part.numeral.trim(), name: { en: tidy(part.name.en), ka: tidy(part.name.ka) },
        rule: part.rule.trim(), min: number(part.min), cap: number(part.cap),
        items: inOrder(part.items).map(item => {
          const heading = headingIds(part.items).has(item.id)
          return {
            id: item.id, code: item.code.trim(), name: { en: tidy(item.name.en), ka: tidy(item.name.ka) },
            // A heading takes no entries: only its own maximum (over its sub-items) matters
            points: heading ? 0 : number(item.points) ?? 0, max_points: number(item.max_points),
            max_entries: heading ? null : number(item.max_entries),
            variable_points: !heading && item.variable ? item.rule.trim() : null, hint: heading ? "" : item.hint.trim(), icon: item.icon,
            parent: item.parent, description: { en: item.description.en.trim(), ka: item.description.ka.trim() },
            default_text: heading ? { en: "", ka: "" } : { en: item.default_text.en.trim(), ka: item.default_text.ka.trim() },
          }
        }),
      })),
    },
  }
}

/** What's wrong, keyed by field: "name", "total_minimum", "<part id>.name", "<item id>.points", ... */
export type Problems = Record<string, string>

function checkNumber(t: T, problems: Problems, key: string, value: string, { min = 0, max, whole = false, required = false }:
  { min?: number; max: number; whole?: boolean; required?: boolean }) {
  if (value.trim() === "") {
    if (required) problems[key] = t("Required.")
    return
  }
  const n = Number(value)
  if (!Number.isFinite(n)) problems[key] = t("Enter a number.")
  else if (whole && !Number.isInteger(n)) problems[key] = t("Enter a whole number.")
  else if (n < min) problems[key] = t("Can't be less than {n}.", { n: min })
  else if (n > max) problems[key] = t("Can't be more than {n}.", { n: max })
}

export function validate(draft: Draft, t: T): Problems {
  const problems: Problems = {}
  if (!draft.name.en.trim()) problems.name = t("Give the form a name.")
  checkNumber(t, problems, "total_minimum", draft.total_minimum, { max: 100000 })
  if (draft.parts.length === 0) problems.parts = t("A form needs at least one part.")
  if (draft.parts.length > LIMITS.parts) problems.parts = t("A form can have at most {n} parts.", { n: LIMITS.parts })
  for (const part of draft.parts) {
    if (!part.name.en.trim()) problems[`${part.id}.name`] = t("Give the part a name.")
    checkNumber(t, problems, `${part.id}.min`, part.min, { max: 100000 })
    checkNumber(t, problems, `${part.id}.cap`, part.cap, { max: 100000 })
    if (!problems[`${part.id}.cap`] && part.min.trim() && part.cap.trim() && Number(part.cap) < Number(part.min)) {
      problems[`${part.id}.cap`] = t("Can't be less than the minimum.")
    }
    if (part.items.length === 0) problems[`${part.id}.items`] = t("Add at least one item, or remove the part.")
    if (part.items.length > LIMITS.items) problems[`${part.id}.items`] = t("A part can have at most {n} items.", { n: LIMITS.items })
    const headings = headingIds(part.items)
    for (const item of part.items) {
      if (!item.name.en.trim()) problems[`${item.id}.name`] = t("Give the item a name.")
      checkNumber(t, problems, `${item.id}.max_points`, item.max_points, { max: LIMITS.maxPoints })
      if (headings.has(item.id)) continue
      checkNumber(t, problems, `${item.id}.points`, item.points, { max: LIMITS.points, required: true })
      checkNumber(t, problems, `${item.id}.max_entries`, item.max_entries, { min: 1, max: LIMITS.entries, whole: true })
      if (item.variable && !item.rule.trim()) problems[`${item.id}.rule`] = t("Explain how the points are worked out.")
    }
  }
  return problems
}

/** "ISU self-assessment (copy)", or "(copy 2)" if that's taken */
export function copyName(name: string, taken: string[]) {
  const lower = new Set(taken.map(value => value.trim().toLowerCase()))
  let candidate = `${name} (copy)`
  for (let n = 2; lower.has(candidate.toLowerCase()); n++) candidate = `${name} (copy ${n})`
  return candidate
}

export const partsCount = (n: number, t: T) => t(n === 1 ? "{n} part" : "{n} parts", { n })
export const itemsCount = (n: number, t: T) => t(n === 1 ? "{n} item" : "{n} items", { n })
export const countLabel = (parts: number, items: number, t: T) => `${partsCount(parts, t)} · ${itemsCount(items, t)}`

/** Points as people read them: 50, 2.5 */
export const points = (value: number, t: T) => t("{n} pts", { n: Number.isInteger(value) ? value : value.toFixed(1) })
