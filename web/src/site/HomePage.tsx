// `/`: the student calendar for signed-in students, the public page for everyone else.
import { Navigate } from '@tanstack/react-router'
import { lazy, Suspense, useRef, type ReactElement } from 'react'
import { useMe } from '@/api/me'
import { homeTarget } from '@/lib/session'
import { StudentHome } from '@/student/StudentHome'
import { PendingScreen } from '@/ui'

// Signed-in students never download the public page.
const PublicPage = lazy(() => import('./PublicPage').then((m) => ({ default: m.PublicPage })))

export function HomePage(): ReactElement {
  const me = useMe()
  // Once signed in, keep the student screen until the navigation to /login after logging out finishes.
  const wasSignedIn = useRef(false)
  if (me) wasSignedIn.current = true
  // The route guard sends staff and the platform owner to their panel, but it lets the page through when `/me`
  // failed with a server error. If `/me` then recovers here, send them on instead of showing the student screen.
  const target = me ? homeTarget(me) : null
  if (target) {
    return target.to === '/platform' ? (
      <Navigate to="/platform" replace />
    ) : (
      <Navigate to={target.to} params={target.params} replace />
    )
  }
  if (wasSignedIn.current) return <StudentHome />
  return (
    <Suspense fallback={<PendingScreen />}>
      <PublicPage />
    </Suspense>
  )
}
