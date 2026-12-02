/** Statistics reports on the server (app/statistics_reports.py) */
import { api } from "./api"
import type { Definition } from "./report-model"
import type { Analysis, EvaluationSet } from "./statistics"

export type ReportBrief = {
  id: string; name: string; owner_name: string; mine: boolean; pages: number
  published_at: string | null; changed_since: boolean; updated_at: string
}
export type Report = ReportBrief & { definition: Definition }

const base = (orgId: string) => `/orgs/${orgId}/statistics/reports`

export const reportsApi = {
  list: (orgId: string) => api<ReportBrief[]>(base(orgId)),
  get: (orgId: string, id: string) => api<Report>(`${base(orgId)}/${id}`),
  create: (orgId: string, name: string, definition: Definition) => api<Report>(base(orgId), { method: "POST", body: { name, definition } }),
  update: (orgId: string, id: string, name: string, definition: Definition) => api<Report>(`${base(orgId)}/${id}`, { method: "PUT", body: { name, definition } }),
  publish: (orgId: string, id: string) => api<Report>(`${base(orgId)}/${id}/publish`, { method: "POST" }),
  unpublish: (orgId: string, id: string) => api<Report>(`${base(orgId)}/${id}/publish`, { method: "DELETE" }),
  remove: (orgId: string, id: string) => api<null>(`${base(orgId)}/${id}`, { method: "DELETE" }),
  /** The test of two variables over just these people */
  test: (orgId: string, set: EvaluationSet, x: string, y: string, people: string[]) =>
    api<Analysis>(`/orgs/${orgId}/statistics/analyze`, { method: "POST", body: { ...set, kind: "bivariate", x, y, person_ids: people } }),
}
