import { capitalize, type Shown } from "../qualifications/sections"
import type { Entry, SectionDef } from "../qualifications/sections"

export const entryTitle = (section: SectionDef, entry: Entry, shown: Shown) =>
  section.titleOf(entry.values, shown) || capitalize(shown.t("untitled {noun}", { noun: shown.t(section.noun) }))
