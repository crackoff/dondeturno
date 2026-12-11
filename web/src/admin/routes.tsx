// Admin panel routes. Owner: phase-2 admin session. Components are loaded lazily, so students never
// download admin code. Add pages here as children of `adminRoute`.
import { createRoute, lazyRouteComponent, redirect } from '@tanstack/react-router'
import type { Membership } from '@/api/types'
import { authedRoute } from '@/app/root'
import { redirectToAdminHome, requireStaff } from '@/lib/guards'

export const adminRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: 'admin/$slug',
  // Admin or teacher of this gym; context gets `membership` (a suspended gym still passes: the layout shows the notice).
  beforeLoad: ({ context, params }) => requireStaff(context.me, params.slug),
  component: lazyRouteComponent(() => import('./AdminLayout'), 'AdminLayout'),
})

const indexRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/',
  beforeLoad: ({ params }) => redirectToAdminHome(params.slug),
})

export interface ScheduleSearch {
  /** Selected schedule id. */
  horario?: number
  /** Any day of the shown week (YYYY-MM-DD). */
  semana?: string
}

export function validateScheduleSearch(search: Record<string, unknown>): ScheduleSearch {
  const out: ScheduleSearch = {}
  const id = Number(search.horario)
  if (Number.isInteger(id) && id > 0) out.horario = id
  if (typeof search.semana === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(search.semana)) out.semana = search.semana
  return out
}

export const scheduleRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'horarios',
  validateSearch: validateScheduleSearch,
  component: lazyRouteComponent(() => import('./schedule/SchedulePage'), 'SchedulePage'),
})

const activitiesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'actividades',
  component: lazyRouteComponent(() => import('./activities/ActivitiesPage'), 'ActivitiesPage'),
})

const studentsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'estudiantes',
  component: lazyRouteComponent(() => import('./students/StudentsPage'), 'StudentsPage'),
})

/** "Equipo", "Escuela" and "Primeros pasos" are for gym admins only; teachers go back to Horarios. */
function requireGymAdmin(membership: Membership, slug: string): void {
  if (membership.role !== 'admin') throw redirect({ to: '/admin/$slug/horarios', params: { slug }, replace: true })
}

/** Primeros pasos: where a self-registered school lands (admins only). */
const welcomeRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'inicio',
  beforeLoad: ({ context, params }) => requireGymAdmin(context.membership, params.slug),
  component: lazyRouteComponent(() => import('./welcome/WelcomePage'), 'WelcomePage'),
})

const staffRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'equipo',
  beforeLoad: ({ context, params }) => requireGymAdmin(context.membership, params.slug),
  component: lazyRouteComponent(() => import('./staff/StaffPage'), 'StaffPage'),
})

const schoolRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'escuela',
  beforeLoad: ({ context, params }) => requireGymAdmin(context.membership, params.slug),
  component: lazyRouteComponent(() => import('./school/SchoolPage'), 'SchoolPage'),
})

export const adminRoutes = [
  adminRoute.addChildren([indexRoute, scheduleRoute, activitiesRoute, studentsRoute, staffRoute, schoolRoute, welcomeRoute]),
]
