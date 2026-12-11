// `/`: the student calendar for signed-in students, the public page for everyone else.
import { lazy, Suspense, useRef, type ReactElement } from 'react'
import { useMe } from '@/api/me'
import { StudentHome } from '@/student/StudentHome'
import { PendingScreen } from '@/ui'

// Signed-in students never download the public page.
const PublicPage = lazy(() => import('./PublicPage').then((m) => ({ default: m.PublicPage })))

export function HomePage(): ReactElement {
  const me = useMe()
  // Once signed in, keep the student screen until the navigation to /login after logging out finishes.
  const wasSignedIn = useRef(false)
  if (me) wasSignedIn.current = true
  if (wasSignedIn.current) return <StudentHome />
  return (
    <Suspense fallback={<PendingScreen />}>
      <PublicPage />
    </Suspense>
  )
}
