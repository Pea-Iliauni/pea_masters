import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type Ref } from "react"
import { createPortal } from "react-dom"
import { useLocation } from "react-router"
import { Maximize2, Minimize2, SendHorizontal, X } from "lucide-react"
import { askEva, closeAssistant, forgetAfterSignOut, newChat, openAssistant, useAssistant, type AssistantRole } from "@/lib/assistant"
import { msg, useT } from "@/lib/i18n"
import { useLanguage } from "@/lib/language-context"
import { EvaFace, type EvaMood } from "./EvaFace"

const toolLabels: Record<string, string> = {
  get_my_profile: msg("Looking at your profile…"),
  get_my_research_outputs: msg("Looking at your research outputs…"),
  get_my_evaluations: msg("Looking at your evaluation…"),
  get_my_suggestions: msg("Checking what could be improved…"),
  get_people_overview: msg("Looking at your people…"),
  get_review_queue: msg("Looking at forms to review…"),
}

const starters: Record<AssistantRole, string[]> = {
  member: [msg("What's missing on my profile?"), msg("How is my evaluation going?"), msg("Which of my publications have no DOI?")],
  coordinator: [msg("Who in my department has no ORCID iD?"), msg("How many forms wait for my review?"), msg("What's missing on my profile?")],
  admin: [msg("How many people have no ORCID iD?"), msg("How many forms wait for my review?"), msg("Who hasn't added anything this year?")],
}

/** **bold** inside a line */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : part)
}

/** EVA's answer: paragraphs and "- " lists, nothing else (no HTML from the answer is ever inserted) */
function Answer({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length) blocks.push(<ul key={blocks.length}>{list.map((item, index) => <li key={index}>{inline(item)}</li>)}</ul>)
    list = []
  }
  for (const line of text.split("\n")) {
    const item = line.match(/^\s*[-•*]\s+(.*)$/)
    if (item) { list.push(item[1]); continue }
    flush()
    if (line.trim()) blocks.push(<p key={blocks.length}>{inline(line)}</p>)
  }
  flush()
  return <>{blocks}</>
}

// Phones: the chat always fills the screen. Keep in sync with eva.css.
const PHONE = "(max-width: 639.98px)"
const subscribePhone = (onChange: () => void) => {
  const query = window.matchMedia(PHONE)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}
const isPhone = () => window.matchMedia(PHONE).matches

/**
 * EVA on every signed-in page: a round face in the bottom-right corner that opens into a chat window. The page stays
 * usable next to the window; expanded, the window fills the screen. Shows only when EVA is on for this person.
 * Rendered in <body>, next to the app, so the app can be switched off (inert) behind the full-screen window.
 */
export function EvaWidget() {
  const { me, open } = useAssistant()
  const [draft, setDraft] = useState("") // here, so closing the window keeps an unsent question
  const launcherRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  useEffect(() => forgetAfterSignOut, [])

  // Closing the window hands the keyboard back to the face
  useEffect(() => {
    if (wasOpen.current && !open) launcherRef.current?.focus()
    wasOpen.current = open
  }, [open])

  if (!me?.available) return null
  return createPortal(open ? <EvaPanel draft={draft} setDraft={setDraft} /> : <EvaLauncher ref={launcherRef} />, document.body)
}

function EvaLauncher({ ref }: { ref: Ref<HTMLButtonElement> }) {
  const t = useT()
  const { me, suggestions, busy } = useAssistant()
  const count = suggestions?.length ?? 0
  // The attention face for a returned form or a near deadline; otherwise a badge with the number of suggestions
  const notes = [
    me?.attention === "returned" ? t("Your form was returned")
      : me?.attention === "deadline" ? (me.days_left === 0 ? t("Today is the last day") : t(me.days_left === 1 ? "{n} day left" : "{n} days left", { n: me.days_left ?? 0 }))
        : "",
    count ? t(count === 1 ? "1 suggestion" : "{n} suggestions", { n: count }) : "",
  ].filter(Boolean)
  const mood: EvaMood = busy ? "thinking" : me?.attention ? "attention" : "idle"
  return (
    <button ref={ref} type="button" className={`eva-launcher${me?.attention ? " needs-attention" : ""}`} onClick={openAssistant}
      aria-haspopup="dialog" aria-label={[t("Ask EVA, your assistant"), ...notes].join(" · ")} title={["EVA", ...notes].join(" · ")}>
      <EvaFace variant="dot" size={46} mood={mood} />
      {count > 0 && <b className="eva-launcher-badge" aria-hidden="true">{count > 9 ? "9+" : count}</b>}
    </button>
  )
}

function EvaPanel({ draft, setDraft }: { draft: string; setDraft: (draft: string) => void }) {
  const t = useT()
  const { language } = useLanguage()
  const { pathname } = useLocation()
  const { me, messages, busy, tool, error } = useAssistant()
  const [expanded, setExpanded] = useState(false)
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false)
  const full = expanded || phone
  const panelRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const left = me ? Math.max(0, me.daily_limit - me.used_today) : 0
  const outOfQuestions = left === 0
  const waiting = busy && (messages[messages.length - 1]?.text ?? "") === ""
  const mood: EvaMood = error ? (error.code === "assistant_daily_limit" ? "sleeping" : "confused")
    : waiting ? "thinking" : busy ? "welcoming" : draft.trim() ? "listening" : outOfQuestions ? "sleeping" : messages.length ? "idle" : "welcoming"

  // Keep the newest part of the conversation in view
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, tool, error])

  // Expanding and shrinking rewrap the text: stay at the newest message, unless the person scrolled up
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    let atEnd = true
    const onScroll = () => { atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40 }
    const resize = new ResizeObserver(() => { if (atEnd) list.scrollTop = list.scrollHeight })
    list.addEventListener("scroll", onScroll, { passive: true })
    resize.observe(list)
    return () => { list.removeEventListener("scroll", onScroll); resize.disconnect() }
  }, [])

  // Ready to type. On phones only the window gets the focus, so the keyboard doesn't cover the welcome.
  useEffect(() => { (isPhone() ? panelRef.current : inputRef.current)?.focus() }, [])

  // Full screen covers the app, so the keyboard and screen readers mustn't wander into it
  useEffect(() => {
    const app = document.getElementById("root")
    if (!full || !app) return
    app.inert = true
    return () => { app.inert = false }
  }, [full])

  // Escape: full screen back to the window, then closed. Next to the page, only while the chat has the focus:
  // the page's own dialogs and menus use Escape too.
  useEffect(() => {
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return
      if (!full && !panelRef.current?.contains(document.activeElement)) return
      if (expanded && !phone) setExpanded(false)
      else closeAssistant()
    }
    document.addEventListener("keydown", onEscape)
    return () => document.removeEventListener("keydown", onEscape)
  }, [full, expanded, phone])

  const send = (text: string) => {
    if (!text.trim() || busy || outOfQuestions) return
    void askEva(text, pathname, language)
    setDraft("")
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send(draft)
    }
  }

  return (
    <section ref={panelRef} className={`eva-panel${full ? " is-full" : ""}`} role="dialog" aria-modal={full || undefined} aria-labelledby="eva-title" aria-describedby="eva-subtitle" tabIndex={-1}>
      <header className="eva-panel-header">
        <EvaFace variant="classic" mood={mood} size={44} />
        <div className="eva-panel-title">
          <h2 id="eva-title">EVA</h2>
          <p id="eva-subtitle">{t(left === 1 ? "Your PEA assistant · {n} question left today" : "Your PEA assistant · {n} questions left today", { n: left })}</p>
        </div>
        {!phone && (
          <button type="button" className="eva-panel-button" onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? t("Exit full screen") : t("Expand to full screen")} title={expanded ? t("Exit full screen") : t("Expand to full screen")}>
            {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          </button>
        )}
        <button type="button" className="eva-panel-button" onClick={closeAssistant} aria-label={t("Close")} title={t("Close")}><X aria-hidden="true" /></button>
      </header>

      <div className="eva-messages" ref={listRef} aria-live="polite" aria-busy={busy}>
        {messages.length === 0 && (
          <div className="eva-welcome">
            <EvaFace variant="companion" mood={outOfQuestions ? "sleeping" : "welcoming"} size={100} className="eva-float" />
            <h3>{t("Hi, I'm EVA")}</h3>
            <p>{t("I can answer questions about your PEA data: your profile, research outputs and evaluation. I can only read; I don't change anything.")}</p>
            {!outOfQuestions && me?.role && (
              <div className="eva-starters">
                {starters[me.role].map(question => <button key={question} type="button" onClick={() => send(t(question))}>{t(question)}</button>)}
              </div>
            )}
          </div>
        )}
        {messages.map(message => message.role === "user"
          ? <div key={message.id} className="eva-message from-user"><div className="eva-bubble">{message.text}</div></div>
          : message.text && <div key={message.id} className="eva-message from-eva"><EvaFace variant="dot" size={36} /><div className="eva-bubble"><Answer text={message.text} /></div></div>)}
        {busy && (tool || waiting) && <p className="eva-status" role="status">{tool ? t(toolLabels[tool] ?? msg("Looking it up…")) : t("Thinking…")}</p>}
        {error && <div className="eva-error" role="alert"><EvaFace variant="dot" mood="confused" size={30} />{t(error.message)}</div>}
      </div>

      <div className="eva-composer">
        <div className="eva-input">
          <label htmlFor="eva-question" className="sr-only">{t("Ask EVA")}</label>
          <textarea ref={inputRef} id="eva-question" rows={1} value={draft} maxLength={4000} disabled={outOfQuestions}
            placeholder={outOfQuestions ? t("No questions left today. Ask again tomorrow.") : t("Ask about your PEA data…")}
            onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} />
          <button type="button" aria-label={t("Send")} disabled={!draft.trim() || busy || outOfQuestions} onClick={() => send(draft)}><SendHorizontal size={18} aria-hidden="true" /></button>
        </div>
        <div className="eva-composer-foot">
          <span>{t("EVA can make mistakes. Chats aren't saved.")}</span>
          {messages.length > 0 && <button type="button" onClick={() => { newChat(); setDraft("") }}>{t("New chat")}</button>}
        </div>
      </div>
    </section>
  )
}
