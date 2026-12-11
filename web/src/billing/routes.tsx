// Public billing pages (no sign-in): `/pago`, Paddle's default payment link.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router'
import { rootRoute } from '@/app/root'

export interface PaySearch {
  /** Paddle transaction id (`txn_…`); Paddle.js reads it from the URL itself. */
  _ptxn?: string
}

export function validatePaySearch(search: Record<string, unknown>): PaySearch {
  const txn = search._ptxn
  return typeof txn === 'string' && /^txn_[a-z0-9]+$/.test(txn) ? { _ptxn: txn } : {}
}

const payRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'pago',
  validateSearch: validatePaySearch,
  component: lazyRouteComponent(() => import('./PayPage'), 'PayPage'),
})

export const billingRoutes = [payRoute]
