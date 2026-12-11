// The route tree. Each area keeps its routes in its own folder and exports one array:
//   src/auth/routes.tsx      → authRoutes      (children of rootRoute)
//   src/billing/routes.tsx   → billingRoutes   (children of rootRoute, lazy chunk)
//   src/student/routes.tsx   → studentRoutes   (children of authedRoute)
//   src/admin/routes.tsx     → adminRoutes     (children of authedRoute, lazy chunk)
//   src/platform/routes.tsx  → platformRoutes  (children of authedRoute, lazy chunk)
// Adding a page inside an area means editing only that area's routes file, never this one.
import type { QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { adminRoutes } from '@/admin/routes'
import { authRoutes } from '@/auth/routes'
import { billingRoutes } from '@/billing/routes'
import { platformRoutes } from '@/platform/routes'
import { studentRoutes } from '@/student/routes'
import { pageScrollerSelector, PendingScreen } from '@/ui'
import { authedRoute, rootRoute } from './root'
import { ErrorScreen } from './screens'

const routeTree = rootRoute.addChildren([
  ...authRoutes,
  ...billingRoutes,
  authedRoute.addChildren([...studentRoutes, ...adminRoutes, ...platformRoutes]),
])

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    // Data freshness is TanStack Query's job, so the router never caches loader results itself.
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: PendingScreen,
    defaultPendingMs: 300,
    defaultErrorComponent: ErrorScreen,
    scrollRestoration: true,
    // Pages with a glass nav scroll inside this element, not the window (see PageScroller).
    scrollToTopSelectors: [pageScrollerSelector],
  })
}

export type AppRouter = ReturnType<typeof createAppRouter>

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter
  }
}
