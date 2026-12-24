import { lazy, Suspense } from "react"
import { Navigate, Outlet } from "react-router"
import { useAuth } from "@/lib/auth"

// Its own file, so the login page doesn't download it
const EvaWidget = lazy(() => import("./eva/EvaPanel").then(module => ({ default: module.EvaWidget })))

/** Wraps the routes that need a signed-in user; anyone else is sent to the login page. */
export function RequireAuth() {
  const { status } = useAuth()
  if (status === "loading") return null // the session check takes a moment; render nothing rather than flash the login page
  if (status !== "signed-in") return <Navigate to="/login" replace />
  return (
    <>
      <Outlet />
      {/* Outside the pages, so the chat stays open while moving between them */}
      <Suspense fallback={null}><EvaWidget /></Suspense>
    </>
  )
}
