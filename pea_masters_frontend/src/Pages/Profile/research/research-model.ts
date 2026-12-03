/** Research overview: the shapes live with the API client; these are the choices the form offers. */
import { msg } from "@/lib/i18n"

export type { Collaboration, Project, ResearchOverview } from "@/lib/profile-entries"

export const PROJECT_TYPES = [msg("International"), msg("Local")]
export const PROJECT_ROLES = [msg("PI"), msg("Co-PI"), msg("Coordinator"), msg("Member"), msg("Consultant")]
