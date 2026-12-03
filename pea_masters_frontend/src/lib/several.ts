/** Several variables at once: the methods, and which variables each takes (app/statistics_multi.py) */
import { msg } from "@/lib/i18n/msg"
import type { Variable } from "@/lib/statistics"

export type Method = "correlation" | "regression" | "anova" | "pca" | "clusters"

export const METHODS: { value: Method; title: string; hint: string }[] = [
  { value: "correlation", title: msg("Correlation matrix"), hint: msg("How every number relates to every other") },
  { value: "regression", title: msg("What explains a number (regression)"), hint: msg("How much each variable matters while the others stay the same") },
  { value: "anova", title: msg("Two categories together (two-way ANOVA)"), hint: msg("Whether two categories make a difference, and whether one depends on the other") },
  { value: "pca", title: msg("Main patterns (PCA)"), hint: msg("The few patterns behind many numbers, and a map of people") },
  { value: "clusters", title: msg("Similar people (clusters)"), hint: msg("Groups of people with similar numbers") },
]

export type SeveralChoice = { method: Method; variables: string[]; outcome: string; clusters: number | null; impute: boolean }

/** What can be ticked for a method */
export function offered(choice: SeveralChoice, variables: Variable[]): Variable[] {
  if (choice.method === "regression") return variables.filter(v => v.key !== choice.outcome)
  return variables.filter(v => v.kind === (choice.method === "anova" ? "category" : "number"))
}

/** The ticked variables the method can use, in the list's order */
export function plainVariables(choice: SeveralChoice, variables: Variable[]): string[] {
  return offered(choice, variables).map(v => v.key).filter(key => choice.variables.includes(key))
}

const WORDS: Record<string, (label: string) => string> = {
  log: label => `log(1 + ${label})`, z: label => `${label} (standardized)`, band: label => `${label} (bands)`,
}

/** A variable's name, also for transformed ones ("log:citations"), as the server words them */
export function variableLabel(key: string, variables: Variable[]): string {
  const label = (k: string) => variables.find(v => v.key === k)?.label ?? k
  const at = key.indexOf(":")
  const how = key.slice(0, at), rest = key.slice(at + 1)
  if (variables.some(v => v.key === key)) return label(key)
  if (how === "cross") return rest.split("|").map(label).join(" × ")
  return WORDS[how]?.(label(rest)) ?? key
}
