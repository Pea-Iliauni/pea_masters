/**
 * Excel downloads for coordinators and Admins: one person's evaluation (from the review page) and a period's results,
 * one row per person (from Administration → Evaluations). The server works out every score and decides who may see
 * what (app/evaluation_reviews.py, app/evaluation_results.py); this only lays the answers out as a workbook.
 * Numbers and dates are real numbers and dates, so the sheets can be sorted, filtered and added up.
 */
import type { Cell } from "write-excel-file/browser"
import type { EvaluationResults, EvaluationReview, FormItem, FormPart, ResultRow, ReviewEntry } from "./evaluations"
import { msg } from "./i18n/msg"
import type { T } from "./i18n"
import { localName } from "./people"

type Language = "KA" | "EN"
type Row = Cell[]

const bold = (value: string): Cell => ({ value, fontWeight: "bold" })
const DATE = "yyyy-mm-dd hh:mm"
const when = (iso: string | null | undefined): Cell => (iso ? { value: new Date(iso), format: DATE } : null)
const day = (iso: string): Cell => ({ value: new Date(`${iso}T00:00:00`), format: "yyyy-mm-dd" })
const num = (value: number | null | undefined): Cell => (value === null || value === undefined ? null : value)
const yesNo = (value: boolean | null, t: T): Cell => (value === null ? null : value ? t("Yes") : t("No"))

const PRIVACY = msg("Contains personal data from PEA. Keep it where only the people who need it can open it, and delete it when it's no longer needed.")

/** A file name without characters Windows or macOS refuse */
const fileName = (parts: string[]) => `${parts.join(" - ").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 150)}.xlsx`

async function write(sheets: { sheet: string; data: Row[]; columns: { width: number }[]; stickyRowsCount?: number }[], name: string) {
  const { default: writeExcelFile } = await import("write-excel-file/browser")
  await writeExcelFile(sheets).toFile(name)
}

/** What the person's form says, in a word */
export function statusOf(row: Pick<ResultRow, "evaluation_id" | "state" | "review_state" | "submitted_at">, t: T): string {
  if (!row.evaluation_id) return t("No form sent")
  if (row.review_state === "approved") return t("Approved")
  if (row.review_state === "returned") return t("Returned")
  if (row.state === "updating") return t("Being updated")
  if (row.submitted_at) return t("Waiting for review")
  return t("Not submitted yet")
}

const decision = { approved: msg("Approved"), rejected: msg("Rejected"), submitted: msg("Waiting for review") } as const

function wosOf(entry: ReviewEntry, t: T): string {
  const check = entry.wos
  if (!check) return ""
  if (check.found) return t("Indexed")
  if (check.registered === false) return t("DOI not registered")
  return check.journalInWos ? t("Not yet; journal indexed") : t("Not indexed")
}

/* ---------- one person's evaluation ---------- */

export async function downloadEvaluation(review: EvaluationReview, language: Language, t: T) {
  const person = review.person
  const unit = (ref: { name: Record<string, string> } | null) => (ref ? localName(ref.name, language) : "")
  const counted = review.final_score ?? review.score
  const items = new Map<string, { part: FormPart; item: FormItem }>(
    review.structure.parts.flatMap(part => part.items.map(item => [item.id, { part, item }] as const)))

  const summary: Row[] = [
    [bold(t("Evaluation")), null],
    [t("Person"), person.display_name],
    [t("Email"), person.email],
    [t("Faculty"), unit(person.faculty)],
    [t("Department"), unit(person.department)],
    [t("Position"), unit(person.position)],
    [t("Period"), review.period.name],
    [t("Period dates"), `${review.period.starts_on} – ${review.period.ends_on}`],
    [t("Form"), localName(review.form_name, language)],
    [t("Submitted"), when(review.submitted_at)],
    [t("Status"), statusOf({ evaluation_id: review.id, state: review.state, review_state: review.review_state, submitted_at: review.submitted_at }, t)],
    [t("Reviewed by"), review.reviewed_by ?? ""],
    [t("Reviewed"), when(review.reviewed_at)],
    [t("Coordinator's comment"), review.review_comment ?? ""],
    [t("Final score"), num(review.final_score)],
    [t("Score from approved entries"), num(review.score)],
    [t("Total minimum"), num(review.total_minimum)],
    [t("Meets the total minimum"), review.total_minimum === null ? null : yesNo(counted >= review.total_minimum, t)],
    [null, null],
    [bold(t("Part")), bold(t("Points (approved)")), bold(t("Minimum")), bold(t("Cap")), bold(t("Meets the minimum"))],
    ...review.parts.map((part): Row => [`${part.numeral} ${localName({ en: part.name, ka: part.name_ka }, language)}`.trim(), part.score, num(part.min), num(part.cap),
      part.min === null ? null : yesNo(part.score >= part.min, t)]),
  ]

  const entries: Row[] = [
    [bold(t("Part")), bold(t("Item")), bold(t("Item name")), bold(t("Description")), bold(t("Detail")), bold(t("Points")), bold(t("Decision")),
      bold(t("Coordinator's comment")), bold("DOI"), bold("Web of Science"), bold(t("Citations")), bold(t("Documents"))],
    ...review.entries.map((entry): Row => {
      const found = items.get(entry.item_id)
      return [
        found ? `${found.part.numeral} ${localName(found.part.name, language)}`.trim() : "",
        found?.item.code ?? entry.item_id,
        found ? localName(found.item.name, language) : "",
        entry.description, entry.detail,
        num(found?.item.variable_points ? entry.points : found?.item.points),
        t(decision[entry.status]), entry.review_comment ?? "", entry.doi ?? "", wosOf(entry, t), num(entry.wos?.timesCited),
        entry.files.map(file => file.name).join(", "),
      ]
    }),
  ]

  const about: Row[] = [
    [bold(t("About this file"))],
    [t("Downloaded from PEA on {date}.", { date: new Date().toLocaleString("en-GB") })],
    [t("Points on the Entries sheet are per entry, before the form's limits. The part and total scores apply them (most an item or part can count) and count approved entries only.")],
    [t("Entries the researcher hid aren't sent, so they aren't here.")],
    [t(PRIVACY)],
  ]

  await write([
    { sheet: t("Summary"), data: summary, columns: [{ width: 32 }, { width: 44 }, { width: 12 }, { width: 10 }, { width: 18 }] },
    { sheet: t("Entries"), data: entries, stickyRowsCount: 1, columns: [{ width: 22 }, { width: 8 }, { width: 44 }, { width: 50 }, { width: 36 }, { width: 9 }, { width: 18 }, { width: 36 }, { width: 28 }, { width: 22 }, { width: 10 }, { width: 36 }] },
    { sheet: t("About"), data: about, columns: [{ width: 140 }] },
  ], fileName([t("PEA evaluation"), person.display_name, review.period.name]))
}

/* ---------- a period's results, one row per person ---------- */

export async function downloadResults(results: EvaluationResults, rows: ResultRow[], language: Language, scope: string, t: T) {
  const unit = (ref: { name: Record<string, string> } | null) => (ref ? localName(ref.name, language) : "")
  // One column per part; with several forms in the period, parts are told apart by their form
  const forms = new Set(rows.map(row => row.form_ref).filter(Boolean))
  const partKey = (row: ResultRow, id: string) => `${row.form_ref}:${id}`
  const partColumns = new Map<string, string>()
  for (const row of rows) {
    for (const part of row.parts) {
      const label = `${part.numeral} ${localName({ en: part.name, ka: part.name_ka }, language)}`.trim()
      partColumns.set(partKey(row, part.id), forms.size > 1 ? `${row.form_name ? localName(row.form_name, language) : row.form_ref}: ${label}` : label)
    }
  }
  const keys = [...partColumns.keys()]

  const header: Row = [
    t("Full name"), t("Email"), t("Faculty"), t("Department"), t("Position"), t("Form"), t("Status"), t("Submitted"), t("Reviewed"), t("Final score"),
    t("Score (approved)"), t("Points claimed"), t("Total minimum"), t("Meets the total minimum"),
    ...keys.map(key => t("{part} (approved)", { part: partColumns.get(key)! })),
    t("Entries"), t("Approved"), t("Rejected"), t("Waiting"),
  ].map(title => bold(String(title)))

  const data: Row[] = [header, ...rows.map((row): Row => {
    const counted = row.final_score ?? row.score
    const parts = new Map(row.parts.map(part => [partKey(row, part.id), part.score]))
    return [
      row.person.display_name, row.person.email, unit(row.person.faculty), unit(row.person.department), unit(row.person.position),
      row.form_name ? localName(row.form_name, language) : "", statusOf(row, t), when(row.submitted_at), when(row.reviewed_at), num(row.final_score),
      num(row.score), num(row.claimed), num(row.total_minimum),
      row.total_minimum === null || counted === null ? null : yesNo(counted >= row.total_minimum, t),
      ...keys.map(key => num(parts.get(key))),
      row.evaluation_id ? row.entries : null, row.evaluation_id ? row.approved : null,
      row.evaluation_id ? row.rejected : null, row.evaluation_id ? row.waiting : null,
    ]
  })]

  const period = results.period
  const about: Row[] = [
    [bold(t("About this file"))],
    [t("Period: {period}", { period: period.name })],
    [t("Period dates:"), day(period.starts_on), day(period.ends_on)],
    [t("People: {scope} ({n})", { scope, n: rows.length })],
    [t("Downloaded from PEA on {date}; figures as of {asOf}.", { date: new Date().toLocaleString("en-GB"), asOf: new Date(results.generated_at).toLocaleString("en-GB") })],
    [t("Only submitted forms have scores: what the researcher sent, as their coordinator sees it. Drafts stay private.")],
    [t("Score (approved): approved entries, within the form's limits (most an item or part can count). Final score: the score when the form was approved.")],
    [t("Points claimed: every entry sent, approved or not, within the same limits. Meets the total minimum uses the final score once approved, the approved score before.")],
    [t(PRIVACY)],
  ]

  await write([
    { sheet: t("Results"), data, stickyRowsCount: 1, columns: header.map((_, index) => ({ width: index < 2 ? 28 : index < 6 ? 24 : 14 })) },
    { sheet: t("About"), data: about, columns: [{ width: 120 }, { width: 14 }, { width: 14 }] },
  ], fileName([t("PEA results"), period.name, scope]))
}
