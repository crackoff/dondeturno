// Route guards, used from `beforeLoad`. Each one has an explicit return type on purpose:
// it keeps TanStack Router's route types from depending on themselves.
import type { QueryClient } from '@tanstack/react-query'
import { redirect } from '@tanstack/react-router'
import { isApiError } from '@/api/client'
import { meQueryOptions } from '@/api/me'
import type { Me, Membership } from '@/api/types'
import { findStaffMembership, homePath, rememberAfterLogin } from './session'

/**
 * Signed-in routes: loads `/me`; signed out → `/login` (remembering where the person wanted to go).
 * School registration (`/escuela/…`) sends them to the school sign-in instead.
 */
export async function requireMe(qc: QueryClient, href: string): Promise<{ me: Me }> {
  const me = await qc.ensureQueryData(meQueryOptions)
  if (!me) {
    rememberAfterLogin(href)
    throw redirect({ to: href.startsWith('/escuela/') ? '/escuela' : '/login' })
  }
  return { me }
}

/** `/login`: already signed in → start page. Network errors keep the login screen. */
export async function redirectIfSignedIn(qc: QueryClient): Promise<void> {
  let me: Me | null = null
  try {
    me = await qc.ensureQueryData(meQueryOptions)
  } catch {
    return
  }
  if (me) throw redirect({ href: homePath(me), replace: true })
}

/**
 * `/`: students and signed-out visitors stay (the page shows the student calendar or the public page);
 * staff and the platform owner go to their panel. Only a network error stops the page (offline PWA → retry screen);
 * any other failure of `/me` still shows the public page.
 */
export async function redirectHomeToPanel(qc: QueryClient): Promise<void> {
  let me: Me | null = null
  try {
    me = await qc.ensureQueryData(meQueryOptions)
  } catch (err) {
    if (isApiError(err, 'network')) throw err
    return
  }
  if (!me) return
  const target = homePath(me)
  if (target !== '/') throw redirect({ href: target, replace: true })
}

/** `/admin/$slug`: needs an admin or teacher membership in that gym. A suspended gym still passes (the layout shows the suspended screen). */
export function requireStaff(me: Me, slug: string): { membership: Membership } {
  const membership = findStaffMembership(me, slug)
  if (!membership) throw redirect({ href: homePath(me), replace: true })
  return { membership }
}

/** `/platform`: needs `is_platform_owner`. */
export function requirePlatformOwner(me: Me): { me: Me } {
  if (!me.user.is_platform_owner) throw redirect({ href: homePath(me), replace: true })
  return { me }
}

/** `/admin/$slug/` → `/admin/$slug/horarios`. */
export function redirectToAdminHome(slug: string): never {
  throw redirect({ to: '/admin/$slug/horarios', params: { slug }, replace: true })
}
