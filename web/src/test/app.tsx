// Helpers for tests that render the real route tree (src/app/router.tsx) in a memory history,
// with `fetch` stubbed. Used by the route tests of each area.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import type { Me, Membership } from '@/api/types'
import { createAppRouter, type AppRouter } from '@/app/router'

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export function gym(slug: string, name = slug): Membership['gym'] {
  return { id: slug.length, slug, name, color: '#0A6E69', country: 'UY', timezone: 'America/Montevideo', status: 'active', logo_url: null }
}

export function member(id: number, role: Membership['role'], slug: string, name = slug): Membership {
  return { id, role, status: 'active', full_name: 'Ana Pérez', gym: gym(slug, name) }
}

/** A signed-in person; with `email`, school staff who signed in by email or Google (no phone). */
export function meOf(memberships: Membership[], owner = false, email: string | null = null): Me {
  return {
    user: {
      id: 1,
      phone: email ? null : '+59899123456',
      email,
      email_verified: email !== null,
      photo_url: null,
      locale: 'es',
      is_platform_owner: owner,
    },
    memberships,
  }
}

/**
 * Stubs `fetch`: `GET /me` answers with `me` (null = 401, signed out), `extra` answers any other call
 * (by path under /api/v1), and everything else is a 404.
 */
export function stubApi(me: Me | null, extra: (path: string) => Response | undefined = () => undefined) {
  const fetchMock = vi.fn(async (input: string) => {
    const path = input.replace(/^\/api\/v1/, '')
    if (path === '/me') return me ? json(200, me) : json(401, { error: { code: 'unauthenticated', message: 'sign in' } })
    return extra(path) ?? json(404, { error: { code: 'not_found', message: 'not found' } })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** jsdom has no scrolling; the router scrolls to the top after a navigation. */
function stubScrolling(): void {
  window.scrollTo = (): void => undefined
  Element.prototype.scrollTo = (): void => undefined
}

function newQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
}

/** Renders the whole app at `path` (call `stubApi` first). Returns the router, to read where it ended up. */
export async function renderApp(path: string): Promise<AppRouter> {
  stubScrolling()
  const queryClient = newQueryClient()
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }))
  await router.load()
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

/**
 * Renders one component inside a router (for components with `<Link>`, such as the sign-in screens).
 * The router has only this page, so links do not lead anywhere; tests read their `href`.
 */
export async function renderInRouter(ui: ReactElement, client: QueryClient = newQueryClient()): Promise<void> {
  stubScrolling()
  const rootRoute = createRootRoute()
  const pageRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => ui })
  const router = createRouter({ routeTree: rootRoute.addChildren([pageRoute]), history: createMemoryHistory({ initialEntries: ['/'] }) })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}
