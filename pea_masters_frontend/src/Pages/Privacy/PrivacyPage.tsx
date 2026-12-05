import { shortDate } from "@/lib/i18n/dates"
import { useLanguage } from "@/lib/language-context"
import { useT } from "@/lib/i18n"
import { Link } from "react-router"
import "./PrivacyPage.css"

/*
 * Public: no sign-in needed, so Google (and anyone) can read it before signing in.
 * Every statement here describes what PEA actually does; change it when PEA changes.
 */

const UPDATED = new Date(2026, 11, 3)

export function PrivacyPage() {
  const t = useT()
  const { language, setLanguage } = useLanguage()
  return (
    <div className="privacy-page">
      <header className="privacy-header">
        <Link to="/login" className="privacy-brand">
          <span aria-hidden="true">PEA</span>
          <div><p>{t("Personnel Evaluation")}</p><small>{t("Ilia State University")}</small></div>
        </Link>
        <div className="privacy-actions">
          <div className="privacy-language" role="group" aria-label={t("Language")}>
            {(["KA", "EN"] as const).map(lang => <button key={lang} type="button" aria-pressed={language === lang} onClick={() => setLanguage(lang)}>{lang}</button>)}
          </div>
          <Link to="/login" className="privacy-signin">{t("Sign in")}</Link>
        </div>
      </header>

      <main className="privacy-content">
        <h1>{t("Privacy")}</h1>
        <p className="privacy-updated">{t("Last updated {date}", { date: shortDate(UPDATED, language) })}</p>

        <p className="privacy-lead">
          {t("PEA (Personnel Evaluation and Academic profile) is Ilia State University's system where academic staff keep their profile and CV and submit evaluation forms, and Coordinators review them. This page explains what PEA keeps about you, who can see it and which outside services it uses.")}
        </p>

        <section aria-labelledby="who">
          <h2 id="who">{t("Who runs PEA")}</h2>
          <p>
            {t("Ilia State University runs PEA on its own server and is responsible for the information in it. Only people the university has registered can sign in, with their university Google account.")}
          </p>
        </section>

        <section aria-labelledby="what">
          <h2 id="what">{t("What PEA keeps")}</h2>
          <ul>
            <li><strong>{t("From your Google account, when you sign in:")}</strong> {t("your name, email address and Google's identifier for your account. PEA never sees your password and has no access to your email, files or anything else in your Google account.")}</li>
            <li><strong>{t("Entered by your organization's Admins:")}</strong> {t("your roles, faculty, department and position.")}</li>
            <li><strong>{t("Entered by you:")}</strong> {t("your biography, photo, qualifications and their supporting documents, research and teaching interests, video lecture links, research identifiers (ORCID iD, Web of Science ResearcherID, Scopus Author ID), your CV, and your evaluation entries with their evidence files.")}</li>
            <li><strong>{t("Added by reviewers:")}</strong> {t("decisions on your evaluation entries and forms, their comments and your final score.")}</li>
            <li><strong>{t("Records that keep PEA secure:")}</strong> {t("when you sign in, the IP address you use, every change made to information in PEA and by whom (the audit log), and your notifications.")}</li>
          </ul>
        </section>

        <section aria-labelledby="see">
          <h2 id="see">{t("Who can see it")}</h2>
          <ul>
            <li><strong>{t("You")}</strong> {t("see everything about yourself.")}</li>
            <li><strong>{t("Your Coordinator")}</strong> {t("sees your profile, supporting documents and evaluation forms, to review them.")}</li>
            <li><strong>{t("Your organization's Admins")}</strong> {t("see the same for everyone in the organization, to manage PEA.")}</li>
            <li><strong>{t("Other people in your organization")}</strong> {t("see your name, role, department and position, and your email unless you hide it. If your profile is visible to the university, as it is at first, they can also open it and see your biography, photo (unless you hide it), qualifications, research and teaching. They never see your supporting documents or your evaluation forms. You choose who sees your profile in Settings.")}</li>
            <li><strong>{t("The people who maintain PEA")}</strong> {t("can reach the information when they need to keep PEA running.")}</li>
          </ul>
          <p>{t("Nothing in PEA is public on the internet: every page needs signing in. (A CV you mark as \"public\" is shown on your profile page, to the people who can open it.)")}</p>
        </section>

        <section aria-labelledby="services">
          <h2 id="services">{t("Outside services")}</h2>
          <p>{t("PEA sends each of these services only what it needs for one job, never your profile, CV or evaluation:")}</p>
          <ul>
            <li><strong>Google:</strong> {t("to sign you in.")}</li>
            <li><strong>Clarivate Web of Science:</strong> {t("the DOIs you enter, to check whether an article is indexed, and your ResearcherID or ORCID iD, to find your publications.")}</li>
            <li><strong>Crossref:</strong> {t("DOIs and journals' ISSNs, to check articles that aren't in Web of Science.")}</li>
            <li><strong>ORCID:</strong> {t("when you connect your ORCID iD you sign in at ORCID, and PEA reads the public works on your ORCID record when you import them.")}</li>
            <li><strong>{t("YouTube or Vimeo:")}</strong> {t("a video lecture's player loads from them, in YouTube's privacy-enhanced mode or with Vimeo's do-not-track setting.")}</li>
          </ul>
        </section>

        <section aria-labelledby="cookies">
          <h2 id="cookies">{t("Cookies and your browser")}</h2>
          <p>
            {t("PEA uses one cookie to keep you signed in (it ends when you sign out, or after 12 hours) and a short-lived one while Google signs you in. Your preferences, such as language and colour theme, are kept in your browser only. There are no advertising or tracking cookies and no analytics.")}
          </p>
        </section>

        <section aria-labelledby="keep">
          <h2 id="keep">{t("How long it's kept")}</h2>
          <p>
            {t("Your information stays in PEA while you belong to the organization, and evaluation records as long as the university needs them. A deactivated account can no longer sign in, but its evaluation records remain. The audit log is never edited. Backups are made every night and kept for 14 days.")}
          </p>
        </section>

        <section aria-labelledby="security">
          <h2 id="security">{t("Security")}</h2>
          <p>
            {t("PEA is only reachable over an encrypted connection (HTTPS), shows each person only what their role allows, and records every change and every refused attempt to see something. It stores no passwords: signing in is done by Google.")}
          </p>
        </section>

        <section aria-labelledby="choices">
          <h2 id="choices">{t("Your choices")}</h2>
          <p>
            {t("You can see and correct most of your information yourself, in My profile, the CV builder and Settings. For anything else, such as your department or position, a question about who has seen your information, or a request to remove it, contact your organization's PEA Admin or Ilia State University.")}
          </p>
        </section>
      </main>

      <footer className="privacy-footer">
        <span>{t("Ilia State University · PEA")}</span>
        <Link to="/login">{t("Back to sign in")}</Link>
      </footer>
    </div>
  )
}
