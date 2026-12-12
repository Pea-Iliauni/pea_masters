import type { ReactNode } from "react"
import { useNavigate } from "react-router"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { DashboardIcon as Icon } from "@/components/ui/app-sidebar"
import { useT } from "@/lib/i18n"
import { useLanguage, type Language } from "@/lib/language-context"
import { useIdentity } from "@/lib/profile"
import { NotificationsMenu } from "./NotificationsMenu"
import { EvaButton } from "@/components/eva/EvaPanel"
import "./app-shell.css"

const languages: Language[] = ["KA", "EN"]

/** Top bar shared by every workspace page. `children` is the page title or breadcrumb. */
export function AppTopbar({ children }: { children: ReactNode }) {
  const t = useT()
  const { language, setLanguage } = useLanguage()
  const { faculty, organization } = useIdentity()
  const place = faculty || organization
  return (
    <header className="dashboard-topbar">
      <div className="topbar-title"><SidebarTrigger />{children}</div>
      <div className="topbar-actions">
        {place && <span className="faculty-pill"><Icon name="imgIconBuilding" />{place}</span>}
        <div className="language-switch" role="group" aria-label={t("Language")}>
          {languages.map(lang => <button key={lang} aria-pressed={language === lang} onClick={() => setLanguage(lang)}>{lang}</button>)}
        </div>
        <EvaButton />
        <NotificationsMenu />
      </div>
    </header>
  )
}

/** "My profile / General information" style breadcrumb for the top bar. */
export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  const t = useT()
  const navigate = useNavigate()
  return (
    <nav aria-label={t("Breadcrumb")}>
      <ol className="breadcrumb">
        {items.map((item, index) => {
          const last = index === items.length - 1
          return (
            <li key={item.label}>
              {last || !item.to
                ? <span aria-current={last ? "page" : undefined}>{item.label}</span>
                : <button onClick={() => navigate(item.to!)}>{item.label}</button>}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
