import { useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { shortDate } from "@/lib/i18n/dates"
import { useLanguage } from "@/lib/language-context"
import { statisticsApi, type EvaluationSet, type WosStatus } from "@/lib/statistics"

/** How many people's Web of Science numbers are there, and getting the rest. It's slow, so only when asked. */
export function WebOfScience({ orgId, set, status, note, onDone }: {
  orgId: string; set: EvaluationSet; status: WosStatus; note: string; onDone: (note: string) => void
}) {
  const t = useT()
  const { language } = useLanguage()
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState("")
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => { gone.current = true }
  }, [])

  if (!status.available || status.people === 0) return null
  const without = status.people - status.searchable

  const run = async () => {
    setError("")
    setProgress({ done: 0, total: 0 })
    let after: string | null = null
    let checked = 0, failed = 0
    let problem = ""
    try {
      do {
        const step: Awaited<ReturnType<typeof statisticsApi.checkWebOfScience>> = await statisticsApi.checkWebOfScience(orgId, set, after)
        checked += step.checked
        failed += step.failed
        after = step.after
        if (gone.current) return
        setProgress({ done: checked + failed, total: checked + failed + step.left })
      } while (after)
    } catch (cause) {
      problem = cause instanceof ApiError ? t(cause.message) : t("Web of Science couldn't be reached. Try again later.")
    }
    if (gone.current) return
    setProgress(null)
    if (failed) problem = [problem, t(failed === 1 ? "{n} person couldn't be checked." : "{n} people couldn't be checked.", { n: failed })].join(" ").trim()
    if (checked) onDone(problem)
    else if (problem) setError(problem)
    else onDone(t("Everyone was checked in the last day, so nothing has changed."))
  }

  return (
    <div className="stats-wos">
      <div>
        <p className="stats-muted">
          <strong>{t("Web of Science numbers:")}</strong> {status.oldest
            ? t(status.people === 1 ? "{checked} of {n} person checked, oldest on {date}." : "{checked} of {n} people checked, oldest on {date}.", { checked: status.checked, n: status.people, date: shortDate(new Date(status.oldest), language) })
            : t(status.people === 1 ? "{checked} of {n} person checked." : "{checked} of {n} people checked.", { checked: status.checked, n: status.people })}
          {without > 0 && ` ${t(without === 1 ? "{n} person without a ResearcherID or ORCID can't be checked." : "{n} people without a ResearcherID or ORCID can't be checked.", { n: without })}`}
        </p>
        <p className="stats-muted" role="status">{progress ? (progress.total ? t("{done} of {total} done…", { done: progress.done, total: progress.total }) : t("Asking Web of Science…")) : note}</p>
        {error && <p className="form-error-summary" role="alert">{error}</p>}
      </div>
      {status.searchable > 0 && (
        <Button variant="outline" className="dashboard-button" disabled={progress !== null} onClick={() => void run()}>
          <RefreshCw />{progress ? t("Checking…") : status.checked ? t("Update the numbers") : t("Get the numbers")}
        </Button>
      )}
    </div>
  )
}
