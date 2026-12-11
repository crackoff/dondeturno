// School staff sign-in and self-registration. Pages load lazily (students never download them).
//   /escuela        public: Google or email link (children of rootRoute)
//   /escuela/nueva  signed in with a verified email: "Creá tu escuela" (children of authedRoute)
import type { QueryClient } from '@tanstack/react-query'
import { createRoute, lazyRouteComponent, redirect } from '@tanstack/react-router'
import { meQueryOptions } from '@/api/me'
import type { Me } from '@/api/types'
import { authedRoute, rootRoute } from '@/app/root'
import { homePath } from '@/lib/session'
import { validateSchoolSignInSearch, type SchoolSignInSearch } from './search'

/** `/escuela`: school staff already signed in by email or Google go to their start page. */
async function redirectSchoolStaff(qc: QueryClient): Promise<void> {
  let me: Me | null = null
  try {
    me = await qc.ensureQueryData(meQueryOptions)
  } catch {
    return
  }
  if (me?.user.email_verified) throw redirect({ href: homePath(me), replace: true })
}

/** `/escuela`: Google errors and expired links always show the page; otherwise signed-in staff move on. */
function schoolSignInGuard(qc: QueryClient, search: SchoolSignInSearch): Promise<void> | void {
  if (search.error || search.link) return
  return redirectSchoolStaff(qc)
}

/** `/escuela/nueva`: needs a verified email (a phone-only account signs in at /escuela first). */
function requireVerifiedEmail(me: Me): void {
  if (!me.user.email_verified) throw redirect({ to: '/escuela', replace: true })
}

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'escuela',
  validateSearch: validateSchoolSignInSearch,
  beforeLoad: ({ context, search }) => schoolSignInGuard(context.queryClient, search),
  component: lazyRouteComponent(() => import('./SchoolSignInPage'), 'SchoolSignInPage'),
})

const registerRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: 'escuela/nueva',
  beforeLoad: ({ context }) => requireVerifiedEmail(context.me),
  component: lazyRouteComponent(() => import('./SchoolRegisterPage'), 'SchoolRegisterPage'),
})

export const schoolPublicRoutes = [signInRoute]
export const schoolRoutes = [registerRoute]
