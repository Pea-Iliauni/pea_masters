import { useT } from "@/lib/i18n"
import { Button } from "@/components/ui/button"

/** Stands in for a profile section while its saved data loads, or when loading failed */
export function SectionLoading({ id, title, status, onRetry }: { id: string; title: string; status: "idle" | "loading" | "error"; onRetry: () => void }) {
  const t = useT()
  return (
    <section id={id} className="profile-section" aria-labelledby={`${id}-heading`}>
      <div className="section-heading"><div><h2 id={`${id}-heading`}>{title}</h2></div></div>
      <div className="dashboard-card" role={status === "error" ? "alert" : "status"}>
        {status === "error"
          ? <>{t("Your {section} couldn't be loaded.", { section: title.toLowerCase() })} <Button variant="link" onClick={onRetry}>{t("Try again")}</Button></>
          : t("Loading your {section}…", { section: title.toLowerCase() })}
      </div>
    </section>
  )
}
