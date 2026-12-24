import { useEffect, useSyncExternalStore } from "react"
import { api, ApiError, toError, type Detail } from "./api"
import { getSession, useSession } from "./auth"
import type { Language } from "./language-context"

/**
 * EVA, the assistant (app/assistant.py). The conversation lives only here, in memory: closing the chat window keeps
 * it, while "New chat", signing out or reloading the page forgets it. The server never stores it.
 */

export type AssistantRole = "admin" | "coordinator" | "member"

export type AssistantMe = {
  /** Switched on for one of this person's roles */
  enabled: boolean
  /** Enabled and connected to the AI: the EVA button shows */
  available: boolean
  organization_id: string | null
  role: AssistantRole | null
  daily_limit: number
  used_today: number
  /** For the EVA button: a returned form, or a deadline a week away or less */
  attention: "returned" | "deadline" | null
  /** With "deadline": days left, 0 on the last day */
  days_left: number | null
}

export type ChatMessage = { id: number; role: "user" | "assistant"; text: string }

export type SuggestionCode =
  | "no_orcid" | "no_doi" | "no_biography" | "no_photo" | "no_research_interests" | "no_outputs" | "nothing_this_year"
  | "people_without_orcid" | "people_nothing_this_year"

export type Suggestion = { code: SuggestionCode; count: number; link: string }

type State = {
  me: AssistantMe | null
  forUser: string | null
  open: boolean
  messages: ChatMessage[]
  busy: boolean
  /** The tool EVA is using right now, e.g. "get_my_research_outputs" */
  tool: string | null
  error: ApiError | null
  /** The dashboard's fixed checks, also counted on the EVA button; null until loaded */
  suggestions: Suggestion[] | null
}

const MAX_SENT = 20 // turns sent back with each question, as the server allows

let state: State = { me: null, forUser: null, open: false, messages: [], busy: false, tool: null, error: null, suggestions: null }
const listeners = new Set<() => void>()
let nextId = 1
let controller: AbortController | null = null

function set(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const getSnapshot = () => state

/** Whether EVA is on for this person, the button's attention state and the suggestions */
export async function refreshAssistant(userId: string | null) {
  // Someone else (or nobody): the previous person's conversation goes, also an answer still being written
  if (userId !== state.forUser) {
    newChat()
    set({ me: null, open: false, suggestions: null, forUser: userId })
  }
  if (!userId) return
  try {
    const me = await api<AssistantMe>("/me/assistant")
    if (state.forUser !== userId) return // signed out meanwhile
    set({ me })
    if (me.enabled) await refreshSuggestions()
  } catch {
    set({ me: null })
  }
}

export async function refreshSuggestions() {
  try {
    set({ suggestions: (await api<{ items: Suggestion[] }>("/me/suggestions")).items })
  } catch {
    set({ suggestions: state.suggestions ?? [] })
  }
}

/** EVA's state; loads whether EVA is on for the signed-in person the first time it's used */
export function useAssistant(): State {
  const session = useSession()
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const userId = session?.id ?? null
  useEffect(() => {
    if (state.forUser !== userId) void refreshAssistant(userId)
  }, [userId])
  return current
}

/** When the signed-in pages close: forgets the conversation if that was because of signing out */
export function forgetAfterSignOut() {
  if (!getSession()) void refreshAssistant(null)
}

export function openAssistant() {
  set({ open: true })
}

/** Closing only hides the chat window: the conversation stays, and an answer being written carries on */
export function closeAssistant() {
  set({ open: false })
}

/** Forgets the conversation */
export function newChat() {
  controller?.abort()
  set({ messages: [], busy: false, tool: null, error: null })
}

/** The conversation as the server wants it: questions and answers taking turns, ending with the new question */
function history(messages: ChatMessage[]) {
  const turns: { role: ChatMessage["role"]; content: string }[] = []
  for (const message of messages) {
    const text = message.text.trim()
    if (!text) continue
    if (turns.length && turns[turns.length - 1].role === message.role) turns[turns.length - 1].content += `\n\n${text}`
    else turns.push({ role: message.role, content: text.slice(0, 4000) })
  }
  while (turns.length && turns[0].role !== "user") turns.shift()
  const recent = turns.slice(-MAX_SENT)
  return recent[0]?.role === "user" ? recent : recent.slice(1)
}

type StreamEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string }
  | { type: "error"; code: string; message: string }
  | { type: "done"; used_today: number; daily_limit: number }

export async function askEva(question: string, page: string, language: Language) {
  const text = question.trim()
  if (!text || state.busy) return
  const asked: ChatMessage = { id: nextId++, role: "user", text }
  const reply: ChatMessage = { id: nextId++, role: "assistant", text: "" }
  const sent = history([...state.messages, asked])
  set({ messages: [...state.messages, asked, reply], busy: true, tool: null, error: null })
  const append = (more: string) => set({ messages: state.messages.map(m => (m.id === reply.id ? { ...m, text: m.text + more } : m)) })
  controller = new AbortController()
  const mine = controller
  try {
    const response = await fetch("/api/v1/me/assistant/chat", {
      method: "POST", credentials: "same-origin", signal: mine.signal,
      headers: { Accept: "application/x-ndjson", "Content-Type": "application/json" },
      body: JSON.stringify({ messages: sent, page, language }),
    })
    if (!response.ok) {
      const data = await response.json().catch(() => null) as { detail?: Detail } | null
      throw toError(response.status, data?.detail)
    }
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    for (;;) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split("\n")
      buffer = done ? "" : lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line) as StreamEvent
        if (event.type === "text") { append(event.text); set({ tool: null }) }
        else if (event.type === "tool") set({ tool: event.name })
        else if (event.type === "error") set({ error: new ApiError(200, event.code, event.message) })
        else if (event.type === "done" && state.me) set({ me: { ...state.me, used_today: event.used_today, daily_limit: event.daily_limit } })
      }
      if (done) break
    }
  } catch (error) {
    if (mine.signal.aborted) return
    set({ error: error instanceof ApiError ? error : new ApiError(0, "offline", "Can't reach the PEA server. Check your connection and try again.") })
    if (error instanceof ApiError && error.code === "assistant_daily_limit" && state.me) set({ me: { ...state.me, used_today: state.me.daily_limit } })
  } finally {
    if (controller === mine) {
      controller = null
      // An answer that never started is taken out, so the question can be asked again
      set({ busy: false, tool: null, messages: state.messages.filter(m => m.id !== reply.id || m.text) })
    }
  }
}

export type AssistantSettings = {
  roles: AssistantRole[]
  daily_limit: number
  monthly_limit: number
  model: "claude-sonnet-5-5" | "claude-haiku-5-5" | "claude-opus-5-5"
}

export type AssistantSettingsOut = AssistantSettings & { connected: boolean; used_this_month: number }

export const assistantSettingsApi = {
  get: (orgId: string) => api<AssistantSettingsOut>(`/orgs/${orgId}/assistant/settings`),
  save: (orgId: string, body: AssistantSettings) => api<AssistantSettingsOut>(`/orgs/${orgId}/assistant/settings`, { method: "PUT", body }),
}
