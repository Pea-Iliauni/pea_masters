/** Reads a CV file in this browser, by what it is rather than by its name. The readers load only when they're needed. */
import type { CvText } from "./cv-import"
import { msg } from "./i18n"

const MAX_BYTES = 15 * 1024 * 1024

export async function readCvFile(file: File, signal: AbortSignal): Promise<CvText & { kind: "pdf" | "docx" }> {
  if (file.size > MAX_BYTES) throw new Error(msg("This file is larger than 15 MB. Save a smaller copy and try again."))
  const bytes = new Uint8Array(await file.arrayBuffer())
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, 1024))
  if (start.startsWith("PK\u0003\u0004")) {
    const { readDocx } = await import("./docx-text")
    return { ...readDocx(bytes), kind: "docx" }
  }
  // Old Word files, and .docx files with a password, are kept in the same kind of container
  if (start.startsWith("ÐÏ\u0011à")) throw new Error(msg("This is an old Word file (.doc), or it has a password. Save it as a PDF or .docx without a password and try again."))
  // Some programs write a few bytes before the PDF starts
  if (!start.includes("%PDF-")) throw new Error(msg("This isn't a PDF or a Word file (.docx). Save your CV as one of them and try again."))
  const { readPdf } = await import("./pdf-text")
  return { ...await readPdf(bytes, signal), kind: "pdf" }
}
