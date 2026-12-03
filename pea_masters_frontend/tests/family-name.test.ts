import { expect, test } from "bun:test"
import { amongAuthors } from "../src/lib/family-name"

test("Latin names, with or without accents", () => {
  expect(amongAuthors("Müller", "Muller, A; Doe, J")).toBe(true)
  expect(amongAuthors("Beridze", "Doe, J")).toBe(false)
  expect(amongAuthors("", "Doe, J")).toBe(true)
})
test("Georgian letters match the name's English spellings", () => {
  expect(amongAuthors("ბერიძე", "Doe, J; Beridze, N")).toBe(true)
  expect(amongAuthors("ყავთარაძე", "Qavtaradze, G")).toBe(true)
  expect(amongAuthors("ყავთარაძე", "Kavtaradze, G")).toBe(true)
  expect(amongAuthors("ჭავჭავაძე", "I. Tchavtchavadze")).toBe(true)
  expect(amongAuthors("ხაჭაპურიძე-წერეთელი", "Khachapuridze-Tsereteli, A")).toBe(true)
  expect(amongAuthors("Beridze", "ბერიძე, ნ")).toBe(true)
})
test("other people's names don't", () => {
  expect(amongAuthors("ბერიძე", "Doe, J; Maisuradze, N")).toBe(false)
  expect(amongAuthors("ძე", "Beridze, N")).toBe(false)
})
