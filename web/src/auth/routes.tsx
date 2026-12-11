import { createRoute } from '@tanstack/react-router'
import { rootRoute } from '@/app/root'
import { redirectIfSignedIn } from '@/lib/guards'
import { LoginPage } from './LoginPage'
import { RedeemPage } from './RedeemPage'

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'login',
  beforeLoad: ({ context }) => redirectIfSignedIn(context.queryClient),
  component: LoginPage,
})

/** `/l/$code?via=email`: the sign-in email marks its links, so the page can offer the school sign-in. */
export interface RedeemSearch {
  via?: 'email'
}

function validateRedeemSearch(search: Record<string, unknown>): RedeemSearch {
  return search.via === 'email' ? { via: 'email' } : {}
}

/** SMS or email short link. The page redeems the code with POST when the person taps "Entrar" (never on GET). */
const redeemRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'l/$code',
  validateSearch: validateRedeemSearch,
  component: RedeemPage,
})

export const authRoutes = [loginRoute, redeemRoute]
