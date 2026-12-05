/** The server's messages in Georgian. (Every message having one: pea_masters_backend/tests/api/test_messages_georgian.py.) */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { KA, translator } from "../src/lib/i18n"
import { SERVER } from "../src/lib/i18n/ka-server"

const t = translator("KA")

test("a message is shown in Georgian, with what the server filled in", () => {
  expect(t("Form not found.")).toBe("ფორმა ვერ მოიძებნა.")
  expect(t("You already have a form called “Form (2026)?”.")).toBe("ფორმა სახელით „Form (2026)?“ უკვე გაქვთ.")
  expect(t("This evaluation opens on 1 Sep 2026.")).toContain("1 სექ")
  expect(t("A department named “Algebra” already exists in this faculty.")).toBe("დეპარტამენტი სახელით „Algebra“ უკვე არსებობს ამ ფაკულტეტში.")
  expect(t("Algebra already has a Coordinator: Ana. Remove their Coordinator role first.")).toContain("„Algebra“ უკვე ჰყავს კოორდინატორი: Ana.")
  expect(t("Too many uploads. Please wait 1 minute and try again.")).toContain("1 წუთს")
  expect(t("Only 3 people have all these values; with 2 things to estimate, at least 6 are needed.")).toContain("მინიმუმ 6")
  expect(t("Nobody with this email is registered in your department.")).toContain("თქვენს დეპარტამენტში")
})

test("a checked form lists every reason", () => {
  expect(t("Please check the form: Field required; The deadline can't be before the start.")).toBe("შეამოწმეთ ფორმა: სავალდებულო ველი შეუვსებელია; ბოლო ვადა დაწყებაზე ადრე ვერ იქნება.")
})

test("what isn't known stays as it was written, and English stays English", () => {
  expect(t("A new kind of message.")).toBe("A new kind of message.")
  expect(translator("EN")("Form not found.")).toBe("Form not found.")
})

test("the browser's own errors are known too", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api.ts"), "utf8")
  const errors = [...api.matchAll(/new ApiError\([^"`]*"[a-z_]+", "([^"]+)"\)/g)].map(m => m[1])
  expect(errors.length).toBeGreaterThan(4)
  expect(errors.filter(text => t(text) === text)).toEqual([])
})

test("every Georgian message keeps what is filled in", () => {
  const bad = Object.entries(SERVER).filter(([en, ka]) => !/[ა-ჰ]/.test(ka) || (ka.match(/\{\d\}/g) ?? []).some(x => !en.includes(x)))
  expect(bad).toEqual([])
})

test("no message has two Georgian texts", () => expect(Object.keys(SERVER).filter(text => Object.hasOwn(KA, text) && KA[text] !== SERVER[text]).map(x => [x, KA[x], SERVER[x]])).toEqual([]))
