// Admin panel routes. Owner: phase-2 admin session. All components come from ./pages, loaded lazily,
// so students never download admin code. Add pages here as children of `adminRoute`.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router'
import { authedRoute } from '@/app/root'
import { redirectToAdminHome, requireStaff } from '@/lib/guards'

const pages = () => import('./pages')

export const adminRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: 'admin/$slug',
  // Admin or teacher of this gym; context gets `membership` (a suspended gym still passes: the layout shows the notice).
  beforeLoad: ({ context, params }) => requireStaff(context.me, params.slug),
  component: lazyRouteComponent(pages, 'AdminLayout'),
})

const indexRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/',
  beforeLoad: ({ params }) => redirectToAdminHome(params.slug),
})

const scheduleRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'horarios',
  component: lazyRouteComponent(pages, 'SchedulePage'),
})

const activitiesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'actividades',
  component: lazyRouteComponent(pages, 'ActivitiesPage'),
})

const studentsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'estudiantes',
  component: lazyRouteComponent(pages, 'StudentsPage'),
})

export const adminRoutes = [adminRoute.addChildren([indexRoute, scheduleRoute, activitiesRoute, studentsRoute])]
