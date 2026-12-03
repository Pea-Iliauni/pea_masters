import { describe, expect, test } from "bun:test"
import { findDois, findIdentifiers, fitted } from "../src/lib/cv-import"
import { emptyDraft } from "../src/lib/research-outputs"

const dois = (lines: string[], links: string[] = []) => findDois({ lines, links }).map(f => f.doi)
const ids = (lines: string[], links: string[] = []) => findIdentifiers({ lines, links })

describe("DOIs in a CV", () => {
  test("however they're written, each once", () => {
    expect(dois(["1. Title. https://doi.org/10.1038/NATURE14539.", "2. doi:10.1000/xyz123, 2024", "3. (10.1016/j.cell.2020.01.001)", "again 10.1000/xyz123"]))
      .toEqual(["10.1038/nature14539", "10.1000/xyz123", "10.1016/j.cell.2020.01.001"])
    expect(dois(["10.1000/a1;10.1000/b2,doi:10.1000/c3"])).toEqual(["10.1000/a1", "10.1000/b2", "10.1000/c3"])
  })
  test("brackets that belong to it stay", () => {
    expect(dois(["See (10.1016/S0140-6736(20)30183-5)."])).toEqual(["10.1016/s0140-6736(20)30183-5"])
  })
  test("cut by the end of a line", () => {
    expect(findDois({ lines: ["doi 10.1038/s41586-", "020-2649-2. Nature"], links: [] })).toEqual([{ doi: "10.1038/s41586-020-2649-2", other: "10.1038/s41586-" }])
    expect(findDois({ lines: ["https://doi.org/10.1038/", "nature14539"], links: [] })).toEqual([{ doi: "10.1038/nature14539" }])
    // May also be whole: what's on the line is tried first
    expect(findDois({ lines: ["10.1000/abc", "Beridze N. Next article"], links: [] })).toEqual([{ doi: "10.1000/abc", other: "10.1000/abcberidze" }])
    expect(findDois({ lines: ["10.1000/abc", "8. Next article"], links: [] })).toEqual([{ doi: "10.1000/abc" }])
    expect(findDois({ lines: ["10.1000/abc", "10.1000/def"], links: [] })).toEqual([{ doi: "10.1000/abc" }, { doi: "10.1000/def" }])
  })
  test("links behind the text count, and complete what's cut", () => {
    expect(dois(["Full text", "10.1038/s41586-"], ["https://doi.org/10.1038%2Fs41586-020-2649-2", "https://example.org/", "https://x.org/%E0%A4%A"])).toEqual(["10.1038/s41586-020-2649-2"])
    expect(dois([], ["https://onlinelibrary.wiley.com/doi/10.1002/adma.2020?af=R#abstract"])).toEqual(["10.1002/adma.2020"])
  })
  test("ordinary numbers aren't DOIs", () => {
    expect(dois(["Budget 10.500/20 GEL", "10.12.2024", "pages 10/12", ""])).toEqual([])
  })
})

describe("the person's identifiers", () => {
  test("found in text and links", () => {
    expect(ids(["ORCID: 0000-0002-1825-0097", "Web of Science ResearcherID", "AAA-1111-2020", "Scopus Author ID: 57190000000"])).toEqual({ researcher_id: "AAA-1111-2020", scopus_id: "57190000000" })
    expect(ids([], ["https://orcid.org/0000-0002-1825-0097", "https://www.webofscience.com/wos/author/record/AAA-1111-2020", "https://www.scopus.com/authid/detail.uri?authorId=57190000000"])).toEqual({ researcher_id: "AAA-1111-2020", scopus_id: "57190000000" })
  })
  test("typos, grant numbers and phone numbers aren't", () => {
    expect(ids(["0000-0002-1825-0098", "Grant FR-1234-2019", "Phone 5991234567"])).toEqual({})
  })
  test("several of one kind: none is offered", () => {
    expect(ids(["Scopus ID 57190000000", "Scopus ID 57190000001"])).toEqual({})
    expect(ids(["Scopus ID 57190000000", "scopus.com/authid/detail.uri?authorId=57190000000"])).toEqual({ scopus_id: "57190000000" })
  })
  test("an ORCID iD is never offered: it's connected by signing in to ORCID", () => {
    expect(ids(["ORCID: 0000-0002-1825-0097"], ["https://orcid.org/0000-0002-1825-0097"])).toEqual({})
  })
})

test("details too long for the server are shortened", () => {
  const draft = fitted({ ...emptyDraft("publication"), title: "t".repeat(700), authors: "Beridze N; ".repeat(500), pages: "1".repeat(60), year: 3000 })
  expect([draft.title.length, draft.pages.length, draft.year]).toEqual([600, 40, null])
  expect(draft.authors.length).toBeLessThanOrEqual(3000)
  expect(draft.authors.endsWith("Beridze N")).toBe(true)
})
