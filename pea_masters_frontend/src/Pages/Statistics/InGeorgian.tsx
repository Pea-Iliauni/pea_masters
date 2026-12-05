/**
 * Shows what's inside in Georgian. Report blocks are drawn by the same components as the rest of Statistics, which write
 * English; this changes the words on the page after they're drawn (text, chart labels and screen-reader names), and
 * again whenever they change. It only ever changes what text says, never adds or removes anything, so React can keep
 * updating it. Whatever people wrote themselves is marked data-verbatim and left alone.
 */
import { useLayoutEffect, useRef } from "react"
import { fit } from "@/components/charts/scales"
import { useLanguage } from "@/lib/language-context"
import { useWords } from "./words"

type T = (text: string) => string
const ATTRIBUTES = ["aria-label", "title"]

function translate(root: HTMLElement, t: T, texts: WeakMap<Text, { from: string; to: string }>, attributes: WeakMap<Element, Record<string, { from: string; to: string }>>) {
  const original = (node: Text) => {
    const known = texts.get(node)
    return known && known.to === node.data ? known.from : node.data // changed since: React wrote something new
  }
  const put = (node: Text, from: string, to: string) => {
    texts.set(node, { from, to })
    if (node.data !== to) node.data = to
  }
  for (const element of [root, ...root.querySelectorAll("*")]) {
    if (element.closest("[data-verbatim]")) continue
    const nodes = [...element.childNodes].filter((n): n is Text => n instanceof Text)
    const full = element.getAttribute("data-full")
    if (full !== null && nodes.length) {
      // A chart label is shortened to fit: the Georgian one is too
      const pixels = Number(element.getAttribute("data-fit"))
      put(nodes[0], original(nodes[0]), fit(t(full), pixels))
    } else if (nodes.length > 1 && element.children.length === 0) {
      // "34", " people.": one sentence
      const from = nodes.map(original)
      const sentence = from.join("")
      const to = t(sentence)
      nodes.forEach((node, i) => put(node, from[i], to === sentence ? from[i] : i === 0 ? to : ""))
    } else {
      for (const node of nodes) put(node, original(node), t(original(node)))
    }
    for (const name of ATTRIBUTES) {
      const value = element.getAttribute(name)
      if (value === null) continue
      const all = attributes.get(element) ?? {}
      const from = all[name]?.to === value ? all[name].from : value
      const to = t(from)
      attributes.set(element, { ...all, [name]: { from, to } })
      if (to !== value) element.setAttribute(name, to)
    }
  }
}

export function InGeorgian({ t, children }: { t: T; children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const texts = useRef(new WeakMap<Text, { from: string; to: string }>())
  const attributes = useRef(new WeakMap<Element, Record<string, { from: string; to: string }>>())
  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    const run = () => translate(element, t, texts.current, attributes.current)
    run()
    const observer = new MutationObserver(() => {
      run()
      observer.takeRecords() // our own changes
    })
    observer.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRIBUTES, "data-full", "data-fit"] })
    return () => observer.disconnect()
  }, [t])
  return <div ref={root} lang="ka" className="in-georgian">{children}</div>
}

/** What's inside in the site's language: results and charts outside reports (a report has a language of its own) */
export function InWords({ children }: { children: React.ReactNode }) {
  const { language } = useLanguage()
  const words = useWords()
  return language === "KA" ? <InGeorgian t={words}>{children}</InGeorgian> : children
}
