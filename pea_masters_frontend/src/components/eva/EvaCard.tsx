import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { BookOpen, ChevronRight, Fingerprint, Image, Lightbulb, FileQuestion, UserRound, UsersRound, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { openAssistant, refreshAssistant, useAssistant, type SuggestionCode } from "@/lib/assistant"
import { useSession } from "@/lib/auth"
import { msg, useT } from "@/lib/i18n"
import { EvaFace } from "./EvaFace"

/** What each fixed check says. {n} is the count. */
const texts: Record<SuggestionCode, { icon: LucideIcon; title: string; one?: string; detail: string }> = {
  no_orcid: { icon: Fingerprint, title: msg("Add your ORCID iD"), detail: msg("It links your publications to you and lets PEA import them.") },
  no_doi: { icon: FileQuestion, title: msg("{n} publications have no DOI"), one: msg("1 publication has no DOI"), detail: msg("A DOI lets PEA check the publication and fill in its details.") },
  no_biography: { icon: UserRound, title: msg("Write a short biography"), detail: msg("Colleagues see it on your profile. A few sentences are enough.") },
  no_photo: { icon: Image, title: msg("Add a profile photo"), detail: msg("It helps colleagues recognise you.") },
  no_research_interests: { icon: Lightbulb, title: msg("Add your research interests"), detail: msg("A few keywords describing what you work on.") },
  no_outputs: { icon: BookOpen, title: msg("Add your research outputs"), detail: msg("Import them from ORCID or add them by hand.") },
  nothing_this_year: { icon: BookOpen, title: msg("Nothing added from this year yet"), detail: msg("Add this year's publications, datasets or software when you have them.") },
  people_without_orcid: { icon: UsersRound, title: msg("{n} people have no ORCID iD"), one: msg("1 person has no ORCID iD"), detail: msg("Among the people you're responsible for.") },
  people_nothing_this_year: { icon: UsersRound, title: msg("{n} people have nothing from this year"), one: msg("1 person has nothing from this year"), detail: msg("No research outputs from this year on their profile.") },
}

const WELCOMED_KEY = "pea.eva.welcomed"

function welcomedBefore() {
  try { return window.localStorage.getItem(WELCOMED_KEY) === "1" } catch { return true }
}

/** The dashboard's "EVA suggests" card: PEA's fixed checks (no AI), and a way to ask EVA */
export function EvaCard() {
  const t = useT()
  const navigate = useNavigate()
  const { me, suggestions: items } = useAssistant()
  const session = useSession()
  const [welcome, setWelcome] = useState(() => !welcomedBefore())
  const enabled = me?.enabled ?? false
  const userId = session?.id ?? null

  // Fresh checks (and the button's state) each time the dashboard opens: something may have been fixed meanwhile
  useEffect(() => { if (userId) void refreshAssistant(userId) }, [userId])

  if (!enabled) return null

  const dismiss = () => {
    setWelcome(false)
    try { window.localStorage.setItem(WELCOMED_KEY, "1") } catch { /* private mode: shown again next time */ }
  }

  return (
    <section className="dashboard-card eva-card" aria-labelledby="eva-card-heading">
      <div className="card-heading">
        <h2 id="eva-card-heading">{t("EVA suggests")}</h2>
        {me?.available && <Button variant="ghost" className="soft-button" onClick={openAssistant}>{t("Ask EVA")}<ChevronRight /></Button>}
      </div>
      {welcome && (
        <div className="eva-card-intro">
          <EvaFace variant="companion" size={88} className="eva-float" />
          <div>
            <p><strong>{t("Hi, I'm EVA")}</strong>{t("Your assistant in PEA. I point out what's missing and answer questions about your profile, research outputs and evaluation.")}</p>
            <div className="eva-card-intro-actions">
              {me?.available && <Button className="dashboard-button" onClick={() => { dismiss(); openAssistant() }}>{t("Ask EVA")}</Button>}
              <Button variant="outline" className="dashboard-button" onClick={dismiss}>{t("Got it")}</Button>
            </div>
          </div>
        </div>
      )}
      {items === null ? <p role="status" className="dashboard-muted">{t("Checking…")}</p>
        : items.length === 0 ? <div className="eva-all-good"><EvaFace variant="dot" mood="success" size={40} />{t("Nothing to suggest right now. Your profile looks complete.")}</div>
          : <div className="eva-suggestions">{items.map(item => {
            const text = texts[item.code]
            const Icon = text.icon
            return (
              <button key={item.code} type="button" className="eva-suggestion" onClick={() => navigate(item.link)}>
                <Icon aria-hidden="true" />
                <div><p>{item.count === 1 && text.one ? t(text.one) : t(text.title, { n: item.count })}</p><small>{t(text.detail)}</small></div>
                <ChevronRight aria-hidden="true" />
              </button>
            )
          })}</div>}
    </section>
  )
}
