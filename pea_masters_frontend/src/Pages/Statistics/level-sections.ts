/** Which sections the overview of a level has, in order */
import type { Dashboard, Level } from "@/lib/statistics"

export function sectionsOf(board: Dashboard, level: Level): string[] {
  if (level === "person") return board.person ? ["person", "person-chart"] : []
  return ["figures", "distribution", ...(board.groups?.groups.length ? ["groups"] : []), "parts", "statuses", ...(board.items.length ? ["items"] : [])]
}
