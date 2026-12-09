// Shared route parents. Areas attach their routes to these from their own folders:
//   rootRoute   – public pages (/login, /l/$code)
//   authedRoute – everything that needs a signed-in person; its context carries `me`
import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, createRoute, Outlet } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { requireMe } from '@/lib/guards'
import { ToastViewport } from '@/ui'
import { NotFoundScreen } from './screens'

export interface RouterContext {
  queryClient: QueryClient
}

function RootLayout(): ReactElement {
  return (
    <>
      <Outlet />
      <ToastViewport />
    </>
  )
}

export const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFoundScreen,
})

/** Pathless layout route: loads `/me` or redirects to /login. Children get `context.me`. */
export const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'authed',
  beforeLoad: ({ context, location }) => requireMe(context.queryClient, location.href),
})
