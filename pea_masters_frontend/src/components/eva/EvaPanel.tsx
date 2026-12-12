import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { useLocation } from "react-router"
import { SendHorizontal } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { askEva, closeAssistant, newChat, openAssistant, useAssistant, type AssistantRole } from "@/lib/assistant"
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

/** The EVA button in the top bar; shows only when EVA is on for this person */
export function EvaButton() {
  const t = useT()
  const { me, suggestions } = useAssistant()
  if (!me?.available) return null
  const count = suggestions?.length ?? 0
  // The attention face for a returned form or a near deadline; otherwise a badge with the number of suggestions
  const notes = [
    me.attention === "returned" ? t("Your form was returned")
      : me.attention === "deadline" ? (me.days_left === 0 ? t("Today is the last day") : t(me.days_left === 1 ? "{n} day left" : "{n} days left", { n: me.days_left ?? 0 }))
        : "",
    count ? t(count === 1 ? "1 suggestion" : "{n} suggestions", { n: count }) : "",
  ].filter(Boolean)
  const mood: EvaMood = me.attention ? "attention" : count ? "notification" : "idle"
  return (
    <>
      <button type="button" className={`eva-button${me.attention ? " needs-attention" : ""}`} onClick={openAssistant}
        aria-label={[t("Ask EVA, your assistant"), ...notes].join(" · ")} title={notes.join(" · ") || undefined}>
        <EvaFace variant="dot" size={28} mood={mood} />
        <span>EVA</span>
        {count > 0 && <b className="eva-button-badge" aria-hidden="true">{count > 9 ? "9+" : count}</b>}
      </button>
      <EvaPanel />
    </>
  )
}

function EvaPanel() {
  const t = useT()
  const { language } = useLanguage()
  const { pathname } = useLocation()
  const { me, open, messages, busy, tool, error } = useAssistant()
  const [draft, setDraft] = useState("")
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
    <Sheet open={open} onOpenChange={next => { if (!next) { closeAssistant(); setDraft("") } }}>
      <SheetContent className="eva-panel">
        <header className="eva-panel-header">
          <EvaFace variant="classic" mood={mood} size={52} />
          <div>
            <SheetTitle>EVA</SheetTitle>
            <SheetDescription>{t(left === 1 ? "Your PEA assistant · {n} question left today" : "Your PEA assistant · {n} questions left today", { n: left })}</SheetDescription>
          </div>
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
            <textarea id="eva-question" rows={1} value={draft} maxLength={4000} disabled={outOfQuestions}
              placeholder={outOfQuestions ? t("No questions left today. Ask again tomorrow.") : t("Ask about your PEA data…")}
              onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} />
            <button type="button" aria-label={t("Send")} disabled={!draft.trim() || busy || outOfQuestions} onClick={() => send(draft)}><SendHorizontal size={18} aria-hidden="true" /></button>
          </div>
          <div className="eva-composer-foot">
            <span>{t("EVA can make mistakes. Chats aren't saved.")}</span>
            {messages.length > 0 && <button type="button" onClick={() => { newChat(); setDraft("") }}>{t("New chat")}</button>}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
