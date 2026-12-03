/** The text and links of a Word file (.docx: XML files in a zip), read in this browser: the file isn't sent anywhere. */
import { strFromU8, unzipSync } from "fflate"
import type { CvText } from "./cv-import"
import { msg } from "./i18n"

const MAX_UNPACKED = 30 * 1024 * 1024 // a small zip can hold a huge file
const PARTS = /^word\/(document|footnotes|endnotes|header\d*|footer\d*)\.xml$/
const LINKS = /^word\/_rels\/.+\.rels$/

function xml(text: string): Document {
  const parsed = new DOMParser().parseFromString(text, "application/xml")
  if (text.includes("<!DOCTYPE") || parsed.querySelector("parsererror")) throw new Error("Not valid XML")
  return parsed
}

const attribute = (element: Element, name: string) => [...element.attributes].find(a => a.localName === name)?.value ?? ""

function paragraphs(part: Document, lines: string[], links: string[]) {
  const walk = (element: Element, line: { text: string; code: string }) => {
    for (const child of element.children) {
      const name = child.localName
      if (name === "p") {
        // A text box is a paragraph inside a paragraph
        const own = { text: "", code: "" }
        walk(child, own)
        lines.push(...own.text.split("\n"))
        for (const link of own.code.matchAll(/HYPERLINK\s+"([^"]+)"/g)) links.push(link[1])
      } else if (name === "t") line.text += child.textContent
      else if (name === "instrText") line.code += child.textContent
      else if (name === "noBreakHyphen") line.text += "-"
      else if (name === "tab") line.text += " "
      else if (name === "br" || name === "cr") line.text += "\n"
      else {
        if (name === "fldSimple") line.code += attribute(child, "instr")
        // "del" is text deleted with tracked changes; "Fallback" repeats the text before it
        if (name !== "del" && name !== "Fallback") walk(child, line)
      }
    }
  }
  walk(part.documentElement, { text: "", code: "" })
}

export function readDocx(bytes: Uint8Array): CvText {
  let total = 0
  let tooLarge = false
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, { filter: file => {
      if (!PARTS.test(file.name) && !LINKS.test(file.name)) return false
      total += file.originalSize
      if (total > MAX_UNPACKED) tooLarge = true
      return !tooLarge
    } })
  } catch (cause) {
    throw new Error(msg("This Word file couldn't be read. It may be damaged: save it again and try once more."), { cause })
  }
  if (tooLarge) throw new Error(msg("This Word file is too large. Save it as a PDF and try again."))
  if (!files["word/document.xml"]) throw new Error(msg("This isn't a PDF or a Word file (.docx). Save your CV as one of them and try again."))
  const lines: string[] = [], links: string[] = []
  try {
    for (const [name, content] of Object.entries(files)) {
      const part = xml(strFromU8(content))
      if (PARTS.test(name)) paragraphs(part, lines, links)
      else for (const link of part.querySelectorAll("Relationship")) {
        if (/\/hyperlink$/.test(attribute(link, "Type"))) links.push(attribute(link, "Target"))
      }
    }
  } catch (cause) {
    throw new Error(msg("This Word file couldn't be read. It may be damaged: save it again and try once more."), { cause })
  }
  return { lines: lines.map(l => l.replaceAll("\u00ad", "")), links }
}
