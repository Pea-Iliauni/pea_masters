import { api } from "./api"

/*
 * The person's page on the university's faculty site (app/faculty_page.py), read so they can fill their profile from
 * it. Nothing is saved by reading it: FacultyImportSheet lets them choose, and fills only empty parts of the profile.
 */

type Localized = { ka: string | null; en: string | null }
type LocalizedList = { ka: string[]; en: string[] }

export type FacultyPage = {
  url: string
  urls: Localized
  email: string | null
  name: Localized
  position: Localized
  photo_url: string | null
  cv_url: string | null
  biography: LocalizedList // paragraphs
  interests: LocalizedList
  publications: string[] // as written on the page
  publication_files: string[]
  courses: LocalizedList
}

export const FACULTY_SITE = "faculty.iliauni.edu.ge"

/** Found by the person's surname and email, or the page at this address. Throws ApiError (404 when not found). */
export const findFacultyPage = (url?: string) =>
  api<FacultyPage>(`/me/faculty-page${url ? `?url=${encodeURIComponent(url)}` : ""}`)

/** The page's photo, sent through PEA: the site's security policy shows only its own images */
export const facultyPhotoPreview = (url: string) => `/api/v1/me/faculty-page/photo?url=${encodeURIComponent(url)}`

/** The DOI of a publication written out as a reference, when Crossref has a work whose title is in it */
export const matchCitation = (citation: string) =>
  api<{ doi: string | null; title: string | null }>(`/crossref/match?citation=${encodeURIComponent(citation.slice(0, 1500))}`)

/** A DOI written in the reference, or an arXiv number (arXiv's DOIs are 10.48550/arXiv.…) */
export function doiIn(citation: string): string | null {
  const doi = citation.match(/\b10\.\d{4,9}\/[^\s"<>]+/)?.[0]
  if (doi) return doi.replace(/[.,;:)\]]+$/, "").toLowerCase()
  const arxiv = citation.match(/arXiv:\s*(\d{4}\.\d{4,5})/i)?.[1]
  return arxiv ? `10.48550/arxiv.${arxiv}` : null
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** Paragraphs as biography HTML, cut at a paragraph so it fits in `limit` characters of text */
export function biographyHtml(paragraphs: string[], limit: number): { html: string; shortened: boolean } {
  const kept: string[] = []
  let length = 0
  for (const paragraph of paragraphs) {
    if (length + paragraph.length > limit) break
    kept.push(paragraph)
    length += paragraph.length
  }
  return { html: kept.map(p => `<p>${escape(p)}</p>`).join(""), shortened: kept.length < paragraphs.length }
}
