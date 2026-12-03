import { useEffect, useState, type ReactNode } from "react"
import { translator } from "./i18n"
import { LanguageContext, type Language } from "./language-context"
import { loadSettings, saveSettings } from "./settings"

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => loadSettings().language)
  // Browsers, screen readers and spell checkers need to know the language
  useEffect(() => {
    document.documentElement.lang = language === "KA" ? "ka" : "en"
    document.title = translator(language)("Personnel Evaluation")
  }, [language])
  // Remember the choice (top bar or Settings) for the next visit
  const setLanguage = (next: Language) => {
    setLanguageState(next)
    saveSettings({ ...loadSettings(), language: next })
  }
  return <LanguageContext.Provider value={{ language, setLanguage }}>{children}</LanguageContext.Provider>
}
