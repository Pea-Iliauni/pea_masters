/**
 * Notifications in Georgian. The server writes them in English (app/evaluation_reviews.py, app/sent_evaluations.py) and
 * keeps the finished text, so each kind of sentence is recognised here. Comments and names stay as they were written.
 * What isn't recognised stays English.
 */
import { MONTHS_KA } from "./dates"
import type { NotificationKind } from "../notifications"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
/** "1 Sep 2026" */
const day = (text: string) => text.replace(/^(\d+) (\w{3}) (\d{4})$/, (whole, d: string, m: string, y: string) => (MONTHS.includes(m) ? `${d} ${MONTHS_KA[MONTHS.indexOf(m)]} ${y}` : whole))

type Rule = [RegExp, (...groups: string[]) => string]
const DATE = "(\\d+ \\w{3} \\d{4})"

const filling = (form: string, from: string | undefined, until: string) =>
  `${form}. ${from ? `შევსება შეგიძლიათ ამ დღიდან: ${day(from)}. ` : ""}ბოლო დღე: ${day(until)}.`
const FILLING: Rule[] = [[new RegExp(`^(.+)\\. You can fill it in (?:from ${DATE} )?until the end of ${DATE}\\.$`), filling]]

const TITLES: Partial<Record<NotificationKind, Rule[]>> = {
  entry_rejected: [[/^An entry was rejected$/, () => "ჩანაწერი უარყოფილია"]],
  form_approved: [[/^Your evaluation was approved$/, () => "თქვენი შეფასება დამტკიცდა"]],
  form_returned: [[/^Your form was returned$/, () => "ფორმა დაგიბრუნდათ"]],
  form_reopened: [[/^Your evaluation was reopened$/, () => "თქვენი შეფასება ხელახლა გაიხსნა"]],
  form_sent: [[/^Your evaluation form is here$/, () => "მოგივიდათ შეფასების ფორმა"]],
  form_changed: [[/^Your evaluation form was changed$/, () => "თქვენი შეფასების ფორმა შეიცვალა"]],
  deadline_extended: [
    [/^Your deadline was extended$/, () => "ვადა გაგიხანგრძლივდათ"],
    [/^Your deadline extension was removed$/, () => "ვადის გახანგრძლივება გაუქმდა"],
  ],
  deadline_soon: [[new RegExp(`^Deadline: ${DATE}$`), date => `ბოლო ვადა: ${day(date)}`]],
  form_submitted: [
    [/^(.+) resubmitted their form$/, name => `${name}: ფორმა ხელახლა ჩაბარდა`],
    [/^(.+) submitted their form$/, name => `${name}: ფორმა ჩაბარდა`],
  ],
}

const DETAILS: Partial<Record<NotificationKind, Rule[]>> = {
  form_approved: [[/^Final score: (\S+) points\.(?: “([\s\S]*)”)?$/, (score, comment) => `საბოლოო ქულა: ${score}.${comment ? ` „${comment}“` : ""}`]],
  form_returned: [[/^“([\s\S]*)” Fix it and resubmit it\.$/, comment => `„${comment}“ შეასწორეთ და ხელახლა ჩააბარეთ.`]],
  form_reopened: [[/^The approval was taken back and your form will be reviewed again\.$/, () => "დამტკიცება გაუქმდა და თქვენი ფორმა ხელახლა განიხილება."]],
  form_sent: FILLING,
  form_changed: FILLING,
  deadline_extended: [
    [new RegExp(`^You have until the end of ${DATE} for (.+)\\.$`), (date, period) => `„${period}“: ახალი ბოლო დღეა ${day(date)}.`],
    [new RegExp(`^(.+) ends on ${DATE}, like for everyone else\\.$`), (period, date) => `„${period}“: ბოლო დღეა ${day(date)}, როგორც ყველასთვის.`],
  ],
  deadline_soon: [
    [new RegExp(`^Your changes to the (.+) form aren't resubmitted yet\\. Resubmit them by the end of ${DATE}\\.$`), (period, date) => `„${period}“: ცვლილებები ჯერ ხელახლა არ ჩაგიბარებიათ. ბოლო დღეა ${day(date)}.`],
    [new RegExp(`^Your (.+) form isn't submitted yet\\. Submit it by the end of ${DATE}\\.$`), (period, date) => `„${period}“: ფორმა ჯერ არ ჩაგიბარებიათ. ბოლო დღეა ${day(date)}.`],
  ],
  form_submitted: [[/^(.+): (\d+) (?:entry|entries) to review\.$/, (period, n) => `${period}: განსახილველია ${n} ჩანაწერი.`]],
}

function apply(rules: Rule[] | undefined, text: string) {
  for (const [pattern, make] of rules ?? []) {
    const found = pattern.exec(text)
    if (found) return make(...found.slice(1))
  }
  return text
}

export const notificationInGeorgian = (kind: NotificationKind, title: string, detail: string) =>
  ({ title: apply(TITLES[kind], title), detail: apply(DETAILS[kind], detail) })
