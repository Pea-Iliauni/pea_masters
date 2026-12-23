import { expect, test } from "bun:test"
import type { FormStructure } from "../src/lib/evaluations"
import { byItem, formScore, toForm } from "../src/Pages/EvaluationForm/evaluation-model"
import { inOrder, moveItem, newItem, removeItem, toDraft, toInput } from "../src/Pages/EvaluationForms/form-draft"

const item = (id: string, points: number, extra: object = {}) =>
  ({ id, code: "", name: { en: id, ka: "" }, points, max_points: null, max_entries: null, variable_points: null, hint: "", icon: "imgIconFile1", ...extra })

// 1.1 is a heading (max 12) over 1.1.1 and 1.1.2; the sub-items are listed out of order on purpose
const structure: FormStructure = {
  version: 1, total_minimum: null, parts: [{
    id: "teach", numeral: "I", name: { en: "Teaching", ka: "" }, rule: "", min: null, cap: null, items: [
      item("courses", 0, { max_points: 12, description: { en: "Courses this year", ka: "კურსები" } }),
      item("other", 1),
      item("lectures", 5, { parent: "courses" }),
      item("seminars", 4, { parent: "courses" }),
    ],
  }],
}

const entry = (item_id: string) => ({ item_id, status: "draft" as const, points: null })

test("a heading takes no entries; its sub-items follow it and are capped together", () => {
  const form = toForm(structure, "KA")
  const [part] = form.parts
  expect(part.items.map(record => record.id)).toEqual(["lectures", "seminars", "other"])
  expect(part.headings.get("courses")?.description).toBe("კურსები")
  expect(form.items.has("courses")).toBe(false)
  // 5 + 5 + 4 = 14 under the heading, capped at 12; plus 1
  const entries = byItem(["lectures", "lectures", "seminars", "other"].map(entry))
  expect(formScore(form, entries).total).toBe(13)
})

test("the editor keeps sub-items with their item when moving, removing and saving", () => {
  const draft = toDraft({ name: { en: "F", ka: "" }, description: "", structure })
  const items = draft.parts[0].items
  expect(inOrder(items).map(i => i.id)).toEqual(["courses", "lectures", "seminars", "other"])
  // Moving the heading down takes its sub-items along; a sub-item moves only among its siblings
  expect(moveItem(items, "courses", 1).map(i => i.id)).toEqual(["other", "courses", "lectures", "seminars"])
  expect(moveItem(inOrder(items), "seminars", -1).map(i => i.id)).toEqual(["courses", "seminars", "lectures", "other"])
  expect(removeItem(items, "courses").map(i => i.id)).toEqual(["other"])
  // Saved in order, and a heading's own points and entry rules are dropped
  const heading = { ...items[0], points: "7", max_entries: "3", hint: "x" }
  const saved = toInput({ ...draft, parts: [{ ...draft.parts[0], items: [heading, ...items.slice(1)] }] }).structure.parts[0].items
  expect(saved.map(i => i.id)).toEqual(["courses", "lectures", "seminars", "other"])
  expect([saved[0].points, saved[0].max_entries, saved[0].hint, saved[0].max_points]).toEqual([0, null, "", 12])
  expect(saved[0].description).toEqual({ en: "Courses this year", ka: "კურსები" })
  expect(newItem().parent).toBeNull()
})

test("an item's default text reaches the entry in the language being read; a heading's is dropped", () => {
  const withDefaults: FormStructure = { ...structure, parts: [{ ...structure.parts[0], items: [
    item("courses", 0, { default_text: { en: "dropped", ka: "" } }),
    item("lectures", 5, { parent: "courses", default_text: { en: "Course: ", ka: "კურსი: " } }),
    item("seminars", 4, { parent: "courses", default_text: { en: "Seminar: ", ka: "" } }),
  ] }] }
  const saved = toInput(toDraft({ name: { en: "F", ka: "" }, description: "", structure: withDefaults })).structure
  const [heading, lectures] = saved.parts[0].items
  expect(heading.default_text).toEqual({ en: "", ka: "" })
  expect(lectures.default_text).toEqual({ en: "Course:", ka: "კურსი:" })
  const georgian = toForm(saved, "KA").items
  expect(georgian.get("lectures")?.defaultText).toBe("კურსი:")
  expect(georgian.get("seminars")?.defaultText).toBe("Seminar:") // no Georgian text: the English one
  expect(toForm(structure).items.get("lectures")?.defaultText).toBeUndefined()
})
