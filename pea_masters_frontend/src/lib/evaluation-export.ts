/**
 * Excel downloads for coordinators and Admins: one person's evaluation (from the review page) and a period's results,
 * one row per person (from Administration → Evaluations). The server works out every score and decides who may see
 * what (app/evaluation_reviews.py, app/evaluation_results.py); this only lays the answers out as a workbook.
 * Numbers and dates are real numbers and dates, so the sheets can be sorted, filtered and added up.
 */
import type { Cell } from "write-excel-file/browser"
import type { EvaluationResults, EvaluationReview, FormItem, FormPart, ResultRow, ReviewEntry } from "./evaluations"
import { localName } from "./people"

type Language = "KA" | "EN"
type Row = Cell[]

const bold = (value: string): Cell => ({ value, fontWeight: "bold" })
const DATE = "yyyy-mm-dd hh:mm"
const when = (iso: string | null | undefined): Cell => (iso ? { value: new Date(iso), format: DATE } : null)
const day = (iso: string): Cell => ({ value: new Date(`${iso}T00:00:00`), format: "yyyy-mm-dd" })
const num = (value: number | null | undefined): Cell => (value === null || value === undefined ? null : value)
const yesNo = (value: boolean | null): Cell => (value === null ? null : value ? "Yes" : "No")

const PRIVACY = "Contains personal data from PEA. Keep it where only the people who need it can open it, and delete it when it's no longer needed."

/** A file name without characters Windows or macOS refuse */
const fileName = (parts: string[]) => `${parts.join(" - ").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 150)}.xlsx`

async function write(sheets: { sheet: string; data: Row[]; columns: { width: number }[]; stickyRowsCount?: number }[], name: string) {
  const { default: writeExcelFile } = await import("write-excel-file/browser")
  await writeExcelFile(sheets).toFile(name)
}

/** What the person's form says, in a word */
export function statusOf(row: Pick<ResultRow, "evaluation_id" | "state" | "review_state" | "submitted_at">): string {
  if (!row.evaluation_id) return "No form sent"
  if (row.review_state === "approved") return "Approved"
  if (row.review_state === "returned") return "Returned"
  if (row.state === "updating") return "Being updated"
  if (row.submitted_at) return "Waiting for review"
  return "Not submitted yet"
}

const decision = { approved: "Approved", rejected: "Rejected", submitted: "Waiting for review" } as const

function wosOf(entry: ReviewEntry): string {
  const check = entry.wos
  if (!check) return ""
  if (check.found) return "Indexed"
  if (check.registered === false) return "DOI not registered"
  return check.journalInWos ? "Not yet; journal indexed" : "Not indexed"
}

/* ---------- one person's evaluation ---------- */

export async function downloadEvaluation(review: EvaluationReview, language: Language) {
  const person = review.person
  const unit = (ref: { name: Record<string, string> } | null) => (ref ? localName(ref.name, language) : "")
  const counted = review.final_score ?? review.score
  const items = new Map<string, { part: FormPart; item: FormItem }>(
    review.structure.parts.flatMap(part => part.items.map(item => [item.id, { part, item }] as const)))

  const summary: Row[] = [
    [bold("Evaluation"), null],
    ["Person", person.display_name],
    ["Email", person.email],
    ["Faculty", unit(person.faculty)],
    ["Department", unit(person.department)],
    ["Position", unit(person.position)],
    ["Period", review.period.name],
    ["Period dates", `${review.period.starts_on} – ${review.period.ends_on}`],
    ["Form", review.form_name.en],
    ["Submitted", when(review.submitted_at)],
    ["Status", statusOf({ evaluation_id: review.id, state: review.state, review_state: review.review_state, submitted_at: review.submitted_at })],
    ["Reviewed by", review.reviewed_by ?? ""],
    ["Reviewed", when(review.reviewed_at)],
    ["Coordinator's comment", review.review_comment ?? ""],
    ["Final score", num(review.final_score)],
    ["Score from approved entries", num(review.score)],
    ["Total minimum", num(review.total_minimum)],
    ["Meets the total minimum", review.total_minimum === null ? null : yesNo(counted >= review.total_minimum)],
    [null, null],
    [bold("Part"), bold("Points (approved)"), bold("Minimum"), bold("Cap"), bold("Meets the minimum")],
    ...review.parts.map((part): Row => [`${part.numeral} ${part.name}`.trim(), part.score, num(part.min), num(part.cap),
      part.min === null ? null : yesNo(part.score >= part.min)]),
  ]

  const entries: Row[] = [
    [bold("Part"), bold("Item"), bold("Item name"), bold("Description"), bold("Detail"), bold("Points"), bold("Decision"),
      bold("Coordinator's comment"), bold("DOI"), bold("Web of Science"), bold("Citations"), bold("Documents")],
    ...review.entries.map((entry): Row => {
      const found = items.get(entry.item_id)
      return [
        found ? `${found.part.numeral} ${found.part.name.en}`.trim() : "",
        found?.item.code ?? entry.item_id,
        found?.item.name.en ?? "",
        entry.description, entry.detail,
        num(found?.item.variable_points ? entry.points : found?.item.points),
        decision[entry.status], entry.review_comment ?? "", entry.doi ?? "", wosOf(entry), num(entry.wos?.timesCited),
        entry.files.map(file => file.name).join(", "),
      ]
    }),
  ]

  const about: Row[] = [
    [bold("About this file")],
    [`Downloaded from PEA on ${new Date().toLocaleString("en-GB")}.`],
    ["Points on the Entries sheet are per entry, before the form's limits. The part and total scores apply them (most an item or part can count) and count approved entries only."],
    ["Entries the researcher hid aren't sent, so they aren't here."],
    [PRIVACY],
  ]

  await write([
    { sheet: "Summary", data: summary, columns: [{ width: 32 }, { width: 44 }, { width: 12 }, { width: 10 }, { width: 18 }] },
    { sheet: "Entries", data: entries, stickyRowsCount: 1, columns: [{ width: 22 }, { width: 8 }, { width: 44 }, { width: 50 }, { width: 36 }, { width: 9 }, { width: 18 }, { width: 36 }, { width: 28 }, { width: 22 }, { width: 10 }, { width: 36 }] },
    { sheet: "About", data: about, columns: [{ width: 140 }] },
  ], fileName(["PEA evaluation", person.display_name, review.period.name]))
}

/* ---------- a period's results, one row per person ---------- */

export async function downloadResults(results: EvaluationResults, rows: ResultRow[], language: Language, scope: string) {
  const unit = (ref: { name: Record<string, string> } | null) => (ref ? localName(ref.name, language) : "")
  // One column per part; with several forms in the period, parts are told apart by their form
  const forms = new Set(rows.map(row => row.form_ref).filter(Boolean))
  const partKey = (row: ResultRow, id: string) => `${row.form_ref}:${id}`
  const partColumns = new Map<string, string>()
  for (const row of rows) {
    for (const part of row.parts) {
      const label = `${part.numeral} ${part.name}`.trim()
      partColumns.set(partKey(row, part.id), forms.size > 1 ? `${row.form_name?.en ?? row.form_ref}: ${label}` : label)
    }
  }
  const keys = [...partColumns.keys()]

  const header: Row = [
    "Name", "Email", "Faculty", "Department", "Position", "Form", "Status", "Submitted", "Reviewed", "Final score",
    "Score (approved)", "Points claimed", "Total minimum", "Meets the total minimum",
    ...keys.map(key => `${partColumns.get(key)} (approved)`),
    "Entries", "Approved", "Rejected", "Waiting",
  ].map(title => bold(String(title)))

  const data: Row[] = [header, ...rows.map((row): Row => {
    const counted = row.final_score ?? row.score
    const parts = new Map(row.parts.map(part => [partKey(row, part.id), part.score]))
    return [
      row.person.display_name, row.person.email, unit(row.person.faculty), unit(row.person.department), unit(row.person.position),
      row.form_name?.en ?? "", statusOf(row), when(row.submitted_at), when(row.reviewed_at), num(row.final_score),
      num(row.score), num(row.claimed), num(row.total_minimum),
      row.total_minimum === null || counted === null ? null : yesNo(counted >= row.total_minimum),
      ...keys.map(key => num(parts.get(key))),
      row.evaluation_id ? row.entries : null, row.evaluation_id ? row.approved : null,
      row.evaluation_id ? row.rejected : null, row.evaluation_id ? row.waiting : null,
    ]
  })]

  const period = results.period
  const about: Row[] = [
    [bold("About this file")],
    [`Period: ${period.name}`],
    ["Period dates:", day(period.starts_on), day(period.ends_on)],
    [`People: ${scope} (${rows.length})`],
    [`Downloaded from PEA on ${new Date().toLocaleString("en-GB")}; figures as of ${new Date(results.generated_at).toLocaleString("en-GB")}.`],
    ["Only submitted forms have scores: what the researcher sent, as their coordinator sees it. Drafts stay private."],
    ["Score (approved): approved entries, within the form's limits (most an item or part can count). Final score: the score when the form was approved."],
    ["Points claimed: every entry sent, approved or not, within the same limits. Meets the total minimum uses the final score once approved, the approved score before."],
    [PRIVACY],
  ]

  await write([
    { sheet: "Results", data, stickyRowsCount: 1, columns: header.map((_, index) => ({ width: index < 2 ? 28 : index < 6 ? 24 : 14 })) },
    { sheet: "About", data: about, columns: [{ width: 120 }, { width: 14 }, { width: 14 }] },
  ], fileName(["PEA results", period.name, scope]))
}
