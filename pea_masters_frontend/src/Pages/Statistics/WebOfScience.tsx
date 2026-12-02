import { useEffect, useRef, useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { statisticsApi, type EvaluationSet, type WosStatus } from "@/lib/statistics"

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`

/** How many people's Web of Science numbers are there, and getting the rest. It's slow, so only when asked. */
export function WebOfScience({ orgId, set, status, note, onDone }: {
  orgId: string; set: EvaluationSet; status: WosStatus; note: string; onDone: (note: string) => void
}) {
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
      problem = cause instanceof ApiError ? cause.message : "Web of Science couldn't be reached. Try again later."
    }
    if (gone.current) return
    setProgress(null)
    if (failed) problem = `${problem} ${people(failed)} couldn't be checked.`.trim()
    if (checked) onDone(problem)
    else if (problem) setError(problem)
    else onDone("Everyone was checked in the last day, so nothing has changed.")
  }

  return (
    <div className="stats-wos">
      <div>
        <p className="stats-muted">
          <strong>Web of Science numbers:</strong> {status.checked} of {people(status.people)} checked{status.oldest && `, oldest on ${new Date(status.oldest).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`}.
          {without > 0 && ` ${people(without)} without a ResearcherID or ORCID can't be checked.`}
        </p>
        <p className="stats-muted" role="status">{progress ? (progress.total ? `${progress.done} of ${progress.total} done…` : "Asking Web of Science…") : note}</p>
        {error && <p className="form-error-summary" role="alert">{error}</p>}
      </div>
      {status.searchable > 0 && (
        <Button variant="outline" className="dashboard-button" disabled={progress !== null} onClick={() => void run()}>
          <RefreshCw />{progress ? "Checking…" : status.checked ? "Update the numbers" : "Get the numbers"}
        </Button>
      )}
    </div>
  )
}
