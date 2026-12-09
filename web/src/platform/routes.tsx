// Platform owner routes. Owner: phase-2 admin + platform session. Components come from ./pages,
// loaded lazily. Add pages here as children of `platformRoute`.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router'
import { authedRoute } from '@/app/root'
import { requirePlatformOwner } from '@/lib/guards'

const pages = () => import('./pages')

export const platformRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: 'platform',
  beforeLoad: ({ context }) => requirePlatformOwner(context.me),
  component: lazyRouteComponent(pages, 'PlatformLayout'),
})

const gymsRoute = createRoute({
  getParentRoute: () => platformRoute,
  path: '/',
  component: lazyRouteComponent(pages, 'GymsPage'),
})

const adminsRoute = createRoute({
  getParentRoute: () => platformRoute,
  path: 'admins',
  component: lazyRouteComponent(pages, 'AdminsPage'),
})

export const platformRoutes = [platformRoute.addChildren([gymsRoute, adminsRoute])]
