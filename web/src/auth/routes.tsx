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

/** SMS short link. The page redeems the code with POST when the person taps "Entrar" (never on GET). */
const redeemRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'l/$code',
  component: RedeemPage,
})

export const authRoutes = [loginRoute, redeemRoute]
