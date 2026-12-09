// Student routes. Owner: phase-2 student session. Add student pages here (children of authedRoute).
import { createRoute, redirect } from '@tanstack/react-router'
import { authedRoute } from '@/app/root'
import type { Me } from '@/api/types'
import { findStudentMembership, homePath } from '@/lib/session'
import { StudentHome } from './StudentHome'

/** `/`: people without a student membership go to their admin panel or the platform. */
function requireStudentHome(me: Me): void {
  const target = homePath(me)
  if (target !== '/') throw redirect({ href: target, replace: true })
}

/** `/g/$gymSlug`: only gyms where the person is a student. */
function requireStudentGym(me: Me, slug: string): void {
  if (!findStudentMembership(me, slug)) throw redirect({ to: '/', replace: true })
}

const homeRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/',
  beforeLoad: ({ context }) => requireStudentHome(context.me),
  component: StudentHome,
})

const gymRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: 'g/$gymSlug',
  beforeLoad: ({ context, params }) => requireStudentGym(context.me, params.gymSlug),
  component: StudentHome,
})

export const studentRoutes = [homeRoute, gymRoute]
