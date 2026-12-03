/**
 * What a CV's text says for certain: DOIs, and the person's own ResearcherID and Scopus Author ID. No guessing: titles without a DOI aren't matched to anything. Works on text, so it's the same for any kind of file.
 */
import type { Identifiers } from "./profile"
import type { OutputDraft } from "./research-outputs"

export type CvText = { lines: string[]; links: string[] }

/** A DOI cut by the end of a line may go on in the next one: `other` is what to try when `doi` doesn't exist */
export type FoundDoi = { doi: string; other?: string }

/** Takes off what isn't part of a DOI: the sentence's full stop, quotes, a bracket that was opened before it */
function trimmed(doi: string): string {
  let out = doi.toLowerCase()
  for (;;) {
    const last = out.at(-1) ?? ""
    const opened = (out.match(/\(/g) ?? []).length, closed = (out.match(/\)/g) ?? []).length
    if (last && (".,;:'\"”’»]}>*".includes(last) || (last === ")" && closed > opened))) out = out.slice(0, -1)
    else return out
  }
}

const whole = (doi: string) => /^10\.\d{4,9}\/\S+$/.test(doi)

function inLink(link: string): string | null {
  let text = link
  try { text = decodeURIComponent(link) } catch { /* a stray % sign */ }
  const found = /10\.\d{4,9}\/[^\s"<>?#&]+/.exec(text)
  return found ? trimmed(found[0]) : null
}

export function findDois({ lines, links }: CvText): FoundDoi[] {
  const found = new Map<string, FoundDoi>()
  for (const link of links) {
    const doi = inLink(link)
    if (doi && whole(doi)) found.set(doi, { doi })
  }
  const linked = [...found.keys()]
  lines.forEach((original, at) => {
    // "10.1000/a;10.1000/b" is two
    const line = original.trimEnd().replace(/[;,|](?=(?:https?:\/\/|doi:|10\.\d{4,9}\/))/gi, " ")
    for (const match of line.matchAll(/10\.\d{4,9}\/[^\s"<>]*/g)) {
      const raw = match[0]
      const doi = trimmed(raw)
      let joined: string | undefined
      if (match.index + raw.length === line.length) {
        const next = /^[a-z0-9(][^\s"<>]*/i.exec(lines[at + 1]?.trim() ?? "")?.[0]
        // "8." or "[8]" starts the next item of the list
        const listed = /^[[(]?\d{1,3}[.)\]]*$/.test(next ?? "")
        if (next && !listed && !/^(10\.\d{4,9}\/|https?:|doi:)/i.test(next)) joined = trimmed(raw + next)
      }
      // The link behind the text has all of it
      if (linked.some(l => l.startsWith(doi))) continue
      const cut = !whole(doi) || /[-/_(]$/.test(raw)
      const [first, second] = cut ? [joined, whole(doi) ? doi : undefined] : [doi, joined]
      if (first && whole(first) && !found.has(first)) found.set(first, { doi: first, ...(second && whole(second) ? { other: second } : {}) })
    }
  })
  return [...found.values()]
}

const unique = (values: string[]) => [...new Set(values)]

/**
 * Each kind only when the CV has exactly one: with several, some belong to other people. No ORCID iD: people prove
 * theirs by signing in to ORCID ("Connect ORCID iD").
 */
export function findIdentifiers({ lines, links }: CvText): Partial<Identifiers> {
  const everything = [...lines, ...links]
  // Grant numbers look like ResearcherIDs, so the words around it have to say what it is
  const researchers = unique(everything.flatMap((text, i) => {
    const around = `${i > 0 && i < lines.length ? lines[i - 1] : ""} ${text}`
    if (!/researcher\s*-?id|web of science|publons|\bwos\b/i.test(around)) return []
    return [...text.matchAll(/(?<![A-Z0-9-])[A-Z]{1,3}-\d{4}-(?:19|20)\d{2}(?![\d-])/g)].map(m => m[0])
  }))
  const scopus = unique(everything.flatMap((text, i) => {
    const link = [...text.matchAll(/authorI[dD]=(\d{8,12})(?!\d)/g)].map(m => m[1])
    const around = `${i > 0 && i < lines.length ? lines[i - 1] : ""} ${text}`
    return link.length || !/scopus[^.]{0,25}\bid\b/i.test(around) ? link : [...text.matchAll(/(?<![\d./-])\d{10,11}(?![\d./-])/g)].map(m => m[0])
  }))
  const only = (values: string[]) => (values.length === 1 ? values[0] : null)
  return Object.fromEntries(Object.entries({ researcher_id: only(researchers), scopus_id: only(scopus) }).filter(([, value]) => value))
}

const LIMITS = { title: 600, venue: 400, volume: 40, issue: 40, pages: 40, version: 60, license: 100, description: 2000 } as const

/** As long as the server takes: an article with a thousand authors keeps the first ones */
export function fitted(draft: OutputDraft): OutputDraft {
  const out = { ...draft }
  for (const [field, limit] of Object.entries(LIMITS) as [keyof typeof LIMITS, number][]) out[field] = out[field].slice(0, limit)
  if (out.authors.length > 3000) out.authors = out.authors.slice(0, out.authors.lastIndexOf(";", 2990))
  if (out.year !== null && (out.year < 1900 || out.year > 2100)) out.year = null
  return out
}
