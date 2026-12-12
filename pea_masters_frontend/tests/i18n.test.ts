/** Every text of the translated pages has Georgian, and nothing on them was left outside t(). */
import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import ts from "typescript"
import { KA, translator } from "../src/lib/i18n"
import { shortDate, shortDateTime } from "../src/lib/i18n/dates"
import { CV } from "../src/lib/i18n/ka-cv"
import { EVALUATION, ISU_FORM } from "../src/lib/i18n/ka-evaluation"
import { HOME } from "../src/lib/i18n/ka-home"
import { PEOPLE } from "../src/lib/i18n/ka-people"
import { PRIVACY } from "../src/lib/i18n/ka-privacy"
import { PROFILE } from "../src/lib/i18n/ka-profile"
import { REVIEWS } from "../src/lib/i18n/ka-reviews"
import { SETTINGS } from "../src/lib/i18n/ka-settings"
import { SHELL } from "../src/lib/i18n/ka-shell"
import { STATISTICS } from "../src/lib/i18n/ka-statistics"
import { notificationInGeorgian } from "../src/lib/i18n/notifications-ka"
import { defaultSettings } from "../src/lib/settings"

const SRC = join(import.meta.dir, "../src")
/** Pages that are fully translated. In Statistics, the results themselves are translated by lib/report-ka.ts. CvPreview is the CV itself, which is in English. */
const DONE = [
  "App.tsx", "Pages/Login/LoginForm.tsx", "Pages/Login/LoginPage.tsx", "Pages/MainPage/HomePage.tsx", "components/layout/AppTopbar.tsx",
  "components/layout/NotificationsMenu.tsx", "components/eva/EvaPanel.tsx", "components/eva/EvaCard.tsx", "components/ui/app-sidebar.tsx", "components/ui/sheet.tsx", "components/ui/sidebar.tsx",
  "components/media/VideoPlayer.tsx", ...["StatisticsPage", "ReportTab", "Canvas", "ReportLook", "Panes", "SeveralForm", "WebOfScience"].map(f => `Pages/Statistics/${f}.tsx`), ...["components/forms", "Pages/EvaluationForm", "Pages/Profile", "Pages/CvBuilder", "Pages/Settings", "Pages/Privacy",
  "Pages/People", "Pages/Evaluations", "Pages/EvaluationForms"].flatMap(folder =>
    (readdirSync(join(SRC, folder), { recursive: true, encoding: "utf8" })).filter(f => f.endsWith(".tsx") && f !== "CvPreview.tsx").map(f => `${folder}/${f.replaceAll("\\", "/")}`)),
]
/** Names, the same in every language, and values the code compares with */
const NAMES = new Set(["PEA", "EVA", "Outlook", "Georgian", "https://", "In review", "Book chapter", "Conference paper",
  "English", "ქართული (Georgian)", "Google:", "Crossref:", "ORCID:", "Clarivate Web of Science:",
  "Web of Science", "Excel", "PDF", "page filters", "PEA statistics report", "+995 5XX XX XX XX", "Invited talk",
  "name.surname@iliauni.edu.ge", "Associate Professor", "School of Business, Technology and Education", "Teaching", "Department of Computer Science evaluation"])
const SHOWN = new Set(["aria-label", "title", "placeholder", "alt", "label", "description", "emptyText", "inputLabel", "submitLabel", "data-label"])

function parse(file: string) {
  return ts.createSourceFile(file, readFileSync(join(SRC, file), "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
}

function visit(node: ts.Node, see: (node: ts.Node) => void) {
  see(node)
  ts.forEachChild(node, child => visit(child, see))
}

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).map(f => f.replaceAll("\\", "/")).filter(f => /\.tsx?$/.test(f) && !f.startsWith("lib/i18n/"))

/** The texts inside t(…) and msg(…): one, or the choices of `t(one ? "a" : "b")` (not the condition's) */
function texts(node: ts.Expression): string[] {
  if (ts.isStringLiteralLike(node)) return [node.text]
  if (ts.isConditionalExpression(node)) return [...texts(node.whenTrue), ...texts(node.whenFalse)]
  if (ts.isParenthesizedExpression(node)) return texts(node.expression)
  return []
}

const used = new Set<string>()
for (const file of files) {
  const source = parse(file)
  if (!/lib\/i18n"|lib\/i18n'|i18n\/msg"|\.\/i18n"|shown\.t\(/.test(source.text)) continue
  visit(source, node => {
    if (!ts.isCallExpression(node) || !node.arguments[0]) return
    const name = node.expression.getText(source)
    if (name === "t" || name === "msg" || name.endsWith(".t") || name.startsWith("translator(")) texts(node.arguments[0]).forEach(text => used.add(text))
  })
}

const braces = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort()

// The built-in form's explanations come from the server
const form = JSON.parse(readFileSync(join(import.meta.dir, "../../pea_masters_backend/app/evaluation_forms/isu_self_assessment.json"), "utf8"))
for (const part of (form.structure ?? form).parts) for (const text of [part.rule, ...part.items.flatMap((item: { hint: string; variable_points: string | null }) => [item.hint, item.variable_points])]) if (text) used.add(text)

test("a text has its Georgian in one place", () => {
  const groups = [SHELL, HOME, EVALUATION, ISU_FORM, PROFILE, CV, SETTINGS, PRIVACY, PEOPLE, REVIEWS, STATISTICS].flatMap(group => Object.keys(group))
  expect(groups.filter((text, i) => groups.indexOf(text) !== i)).toEqual([])
})

describe("the dictionary", () => {
  test("has every text", () => expect([...used].filter(text => !Object.hasOwn(KA, text))).toEqual([]))
  test("has no text nobody uses", () => expect(Object.keys(KA).filter(text => !used.has(text))).toEqual([]))
  test("keeps what is filled in", () => expect(Object.entries(KA).filter(([en, ka]) => String(braces(en)) !== String(braces(ka)))).toEqual([]))
  test("is in Georgian", () => expect(Object.entries(KA).filter(([en, ka]) => !/[ა-ჰ]/.test(ka) && /[a-z]{3}/i.test(en.replace(/\{\w+\}/g, "")))).toEqual([]))
})

/** Inside t(…) or msg(…), words(…) of a report (translated after it's drawn), an import or a type */
function within(node: ts.Node, source: ts.SourceFile) {
  for (let at = node.parent; at; at = at.parent) {
    if (ts.isCallExpression(at) && /^(t|msg|words|translator.*|.*\.t)$/.test(at.expression.getText(source))) return true
    if (ts.isImportDeclaration(at) || ts.isTypeNode(at)) return true
  }
  return false
}

test("translated pages have no English outside t()", () => {
  const left: string[] = []
  for (const file of DONE) {
    const source = parse(file)
    visit(source, node => {
      let text = ""
      if (ts.isJsxText(node) && within(node, source)) return
      else if (ts.isJsxText(node)) text = node.text
      else if (ts.isJsxAttribute(node) && SHOWN.has(node.name.getText(source)) && node.initializer && ts.isStringLiteral(node.initializer)) text = node.initializer.text
      // {open ? "Close" : "Open"} between tags
      else if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) text = texts(node.expression).join(" ")
      // `${n} documents` and [a, "No file"].join(): a sentence outside t() anywhere in the code
      else if (ts.isTemplateExpression(node) && !within(node, source)) {
        const words = [node.head.text, ...node.templateSpans.map(span => span.literal.text)].join(" ")
        if (/(^|s)[A-Za-z]{2,} [a-z]{2,}/.test(words.replace(/\b[a-z]+-[a-z-]+\b/g, "")) && !/^(https?|mailto):|^#|=/.test(words.trim())) text = words
      }
      else if (ts.isStringLiteral(node) && /^[A-Z“][^{}]*[a-z]+ [a-z]/.test(node.text) && !within(node, source)) text = node.text
      text = text.trim()
      if (/[A-Za-z]{2}/.test(text) && !NAMES.has(text)) left.push(`${file}: ${text}`)
    })
  }
  expect(left).toEqual([])
})

test("Georgian comes first, and fills in values", () => {
  expect(defaultSettings.language).toBe("KA")
  expect(translator("KA")("{n} days left", { n: 3 })).toBe("დარჩა 3 დღე")
  expect(translator("EN")("{n} days left", { n: 3 })).toBe("3 days left")
  expect(translator("KA")("Not translated")).toBe("Not translated")
  expect(translator("KA")("constructor")).toBe("constructor")
})

test("dates", () => {
  expect(shortDate(new Date("2026-12-04T12:00:00"), "KA")).toBe("4 დეკ. 2026")
  expect(shortDate(new Date("2026-12-04T12:00:00"), "KA", false)).toBe("4 დეკ.")
  expect(shortDate(new Date("2026-12-04T12:00:00"), "EN")).toBe("4 Dec 2026")
  expect(shortDateTime(new Date("2026-12-04T14:30:00"), "KA")).toBe("4 დეკ. 14:30")
  expect(shortDateTime(new Date("2026-12-04T14:30:00"), "EN")).toBe("4 Dec, 14:30")
})

test("notifications the server wrote in English", () => {
  const ka = notificationInGeorgian
  expect(ka("form_submitted", "Nino Beridze resubmitted their form", "2026: 1 entry to review.")).toEqual({ title: "Nino Beridze: ფორმა ხელახლა ჩაბარდა", detail: "2026: განსახილველია 1 ჩანაწერი." })
  expect(ka("form_approved", "Your evaluation was approved", "Final score: 12.5 points. “Well done.”").detail).toBe("საბოლოო ქულა: 12.5. „Well done.“")
  expect(ka("form_approved", "Your evaluation was approved", "Final score: 12 points.").detail).toBe("საბოლოო ქულა: 12.")
  expect(ka("form_sent", "Your evaluation form is here", "2026: ISU form. You can fill it in until the end of 1 Sep 2026.").detail).toBe("2026: ISU form. ბოლო დღე: 1 სექ. 2026.")
  expect(ka("form_changed", "", "2026: ISU form. You can fill it in from 1 Aug 2026 until the end of 1 Sep 2026.").detail).toContain("1 აგვ. 2026")
  expect(ka("deadline_soon", "Deadline: 1 May 2026", "Your 2026 form isn't submitted yet. Submit it by the end of 1 May 2026.")).toEqual({ title: "ბოლო ვადა: 1 მაი 2026", detail: "„2026“: ფორმა ჯერ არ ჩაგიბარებიათ. ბოლო დღეა 1 მაი 2026." })
  expect(ka("entry_rejected", "An entry was rejected", "“My article”: no file")).toEqual({ title: "ჩანაწერი უარყოფილია", detail: "“My article”: no file" })
  expect(ka("form_returned", "Something new", "").title).toBe("Something new")
})
