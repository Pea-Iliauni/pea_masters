/**
 * The text and links of a PDF, read in this browser: the file isn't sent anywhere. Loaded only when it's needed, since
 * pdf.js is large.
 */
import type { CvText } from "./cv-import"
import { msg } from "./i18n"

const MAX_PAGES = 150

export async function readPdf(bytes: Uint8Array, signal: AbortSignal): Promise<CvText> {
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({ data: bytes, disableFontFace: true, useSystemFonts: false, stopAtErrors: false })
  try {
    const document = await task.promise
    const lines: string[] = [], links: string[] = []
    for (let n = 1; n <= Math.min(document.numPages, MAX_PAGES); n++) {
      signal.throwIfAborted()
      const page = await document.getPage(n)
      let line = ""
      for (const item of (await page.getTextContent()).items) {
        if (!("str" in item)) continue
        line += item.str
        if (item.hasEOL) { lines.push(line); line = "" }
      }
      lines.push(line)
      for (const note of await page.getAnnotations()) {
        const url = (note as { url?: unknown; unsafeUrl?: unknown }).url ?? (note as { unsafeUrl?: unknown }).unsafeUrl
        if (typeof url === "string") links.push(url)
      }
      page.cleanup()
    }
    return { lines: lines.map(l => l.replaceAll("\u00ad", "")), links }
  } catch (cause) {
    if ((cause as Error).name === "AbortError") throw cause
    if ((cause as Error).name === "PasswordException") throw new Error(msg("This PDF has a password. Save a copy without one and try again."), { cause })
    throw new Error(msg("This PDF couldn't be read. It may be damaged: save it again and try once more."), { cause })
  } finally {
    void task.destroy()
  }
}
