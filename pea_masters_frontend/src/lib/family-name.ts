/**
 * Whether a family name is among the authors, also when one is in Georgian letters and the other in Latin ones:
 * "ბერიძე" is "Beridze". Georgian names are spelled in several ways in English ("Qavtaradze", "Kavtaradze"), so
 * spellings of the same Georgian letter count as equal.
 */
const LATIN: Record<string, string> = {
  ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t", ი: "i", კ: "k", ლ: "l", მ: "m", ნ: "n", ო: "o", პ: "p",
  ჟ: "zh", რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "p", ქ: "k", ღ: "gh", ყ: "q", შ: "sh", ჩ: "ch", ც: "ts", ძ: "dz", წ: "ts",
  ჭ: "ch", ხ: "kh", ჯ: "j", ჰ: "h",
}
const georgian = /[ა-ჰ]/

const plain = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[^\p{L}]/gu, "")

const spelling = (text: string) => plain(text).replace(/[ა-ჰ]/g, letter => LATIN[letter])
  .replace(/tch/g, "ch").replace(/kh|q|x/g, "k").replace(/gh/g, "g").replace(/ph/g, "p").replace(/th/g, "t")
  .replace(/tz|ts/g, "c").replace(/zh/g, "j")

/** `authors` like "Beridze, N; Doe, J". An unknown family name (empty) counts as found: there's nothing to compare. */
export function amongAuthors(familyName: string, authors: string): boolean {
  const name = plain(familyName)
  if (!name) return true
  if (plain(authors).includes(name)) return true
  if (!georgian.test(familyName.toLowerCase()) && !georgian.test(authors.toLowerCase())) return false
  return authors.split(/[\s,;.]+/).some(word => spelling(word) === spelling(familyName))
}
