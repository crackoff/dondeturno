// Student routes. Owner: phase-2 student session. Add student pages here (children of authedRoute).
// `/` itself lives in src/site/routes.tsx: it shows the student calendar when signed in and the public page when not.
import { createRoute, redirect } from '@tanstack/react-router'
import { authedRoute } from '@/app/root'
import type { Me } from '@/api/types'
import { findStudentMembership } from '@/lib/session'
import { StudentHome } from './StudentHome'

/** `/g/$gymSlug`: only gyms where the person is a student. */
function requireStudentGym(me: Me, slug: string): void {
  if (!findStudentMembership(me, slug)) throw redirect({ to: '/', replace: true })
}

const gymRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: 'g/$gymSlug',
  beforeLoad: ({ context, params }) => requireStudentGym(context.me, params.gymSlug),
  component: StudentHome,
})

export const studentRoutes = [gymRoute]
