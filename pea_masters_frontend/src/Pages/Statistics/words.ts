/**
 * The words of the statistics in the site's language. The server writes them in English (variables, departments,
 * statuses, titles made from them); lib/report-ka.ts knows their Georgian, and Names holds the names from the data.
 */
import { createContext, useContext, useMemo } from "react"
import { translator } from "@/lib/i18n"
import { useLanguage, type Language } from "@/lib/language-context"
import { georgian } from "@/lib/report-ka"

/** English name -> Georgian, for departments, positions and form items */
export const Names = createContext<Record<string, string>>({})

const NO_NAMES: Record<string, string> = {}
/** The groups variables are listed in: "Research" here isn't the form's part of that name */
export const useGroupWords = () => useWords(NO_NAMES)

export function useWords(own?: Record<string, string>): (text: string) => string {
  const { language } = useLanguage()
  const given = useContext(Names)
  const names = own ?? given
  return useMemo(() => wordsOf(language, names), [language, names])
}

function wordsOf(language: Language, names: Record<string, string>) {
  if (language !== "KA") return (text: string) => text
  const known = georgian(names), site = translator("KA")
  return (text: string) => {
    const found = known(text)
    return found === text ? site(text) : found
  }
}
