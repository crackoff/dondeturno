// Where a person goes after signing in, and which memberships they have.
import type { Me, Membership, Role } from '@/api/types'
import { formatPhone } from './phone'

const AFTER_LOGIN_KEY = 'dt.afterLogin'
const LAST_GYM_KEY = 'dt.gym'

/** Only same-origin app paths; never the auth pages themselves. */
export function isSafeAppPath(path: unknown): path is string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return false
  return !(
    path === '/login' ||
    path.startsWith('/login?') ||
    path.startsWith('/l/') ||
    path === '/escuela' ||
    path.startsWith('/escuela?')
  )
}

/**
 * Remembers the page a signed-out person tried to open. The SMS link may open in another tab,
 * so it lives in localStorage (not in the URL) and is used once after redeem.
 */
export function rememberAfterLogin(path: string): void {
  if (!isSafeAppPath(path)) return
  try {
    localStorage.setItem(AFTER_LOGIN_KEY, JSON.stringify({ path, at: Date.now() }))
  } catch {
    /* storage unavailable */
  }
}

/** The remembered page (if fresh: under 1 hour), removed on read. */
export function takeAfterLogin(): string | null {
  try {
    const raw = localStorage.getItem(AFTER_LOGIN_KEY)
    localStorage.removeItem(AFTER_LOGIN_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as { path?: unknown; at?: unknown }
    if (typeof v.at !== 'number' || Date.now() - v.at > 60 * 60_000) return null
    return isSafeAppPath(v.path) ? v.path : null
  } catch {
    return null
  }
}

export function membershipsWithRole(me: Me, roles: readonly Role[]): Membership[] {
  return me.memberships.filter((m) => roles.includes(m.role))
}

/** Staff memberships, one per gym (admin preferred over teacher), in membership order. */
export function staffGyms(me: Me): Membership[] {
  const out: Membership[] = []
  for (const m of me.memberships) {
    if (m.role !== 'admin' && m.role !== 'teacher') continue
    const i = out.findIndex((x) => x.gym.id === m.gym.id)
    if (i === -1) out.push(m)
    else if (m.role === 'admin') out[i] = m
  }
  return out
}

/** The parts of the app a person may open: student calendar, admin panel per gym, platform. */
export interface PanelLinks {
  student: boolean
  staff: Membership[]
  owner: boolean
}

export function panelLinks(me: Me): PanelLinks {
  return {
    student: me.memberships.some((m) => m.role === 'student'),
    staff: staffGyms(me),
    owner: me.user.is_platform_owner,
  }
}

/** Staff membership (admin preferred over teacher) for a gym slug. */
export function findStaffMembership(me: Me, slug: string): Membership | undefined {
  const inGym = me.memberships.filter((m) => m.gym.slug === slug)
  return inGym.find((m) => m.role === 'admin') ?? inGym.find((m) => m.role === 'teacher')
}

export function findStudentMembership(me: Me, slug: string): Membership | undefined {
  return me.memberships.find((m) => m.role === 'student' && m.gym.slug === slug)
}

export function rememberLastGym(slug: string): void {
  try {
    localStorage.setItem(LAST_GYM_KEY, slug)
  } catch {
    /* storage unavailable */
  }
}

/** Student membership for `/`: the last gym used, else the first active gym, else the first one. */
export function defaultStudentMembership(me: Me): Membership | undefined {
  const students = membershipsWithRole(me, ['student'])
  let last: string | null = null
  try {
    last = localStorage.getItem(LAST_GYM_KEY)
  } catch {
    /* storage unavailable */
  }
  return (
    students.find((m) => m.gym.slug === last) ??
    students.find((m) => m.gym.status === 'active') ??
    students[0]
  )
}

/** Where school registration lives (signed in with Google or an email link, no school yet). */
export const SCHOOL_REGISTER_PATH = '/escuela/nueva'

/** Where a person who is not a student starts: their admin panel, the platform, or school registration. */
export type HomeTarget =
  | { to: '/admin/$slug/horarios'; params: { slug: string } }
  | { to: '/platform' }
  | { to: typeof SCHOOL_REGISTER_PATH }

/**
 * The panel of a staff member or the platform owner; registration for someone who signed in by email or Google
 * and has no school yet; null for students and for people with nothing to open.
 */
export function homeTarget(me: Me): HomeTarget | null {
  if (me.memberships.some((m) => m.role === 'student')) return null
  const staff = me.memberships.find((m) => m.role === 'admin') ?? me.memberships.find((m) => m.role === 'teacher')
  if (staff) return { to: '/admin/$slug/horarios', params: { slug: staff.gym.slug } }
  if (me.user.is_platform_owner) return { to: '/platform' }
  if (me.user.email && me.memberships.length === 0) return { to: SCHOOL_REGISTER_PATH }
  return null
}

/** Start page for a person: student calendar, else their admin panel, the platform or school registration. */
export function homePath(me: Me): string {
  const target = homeTarget(me)
  if (!target) return '/'
  return 'params' in target ? `/admin/${encodeURIComponent(target.params.slug)}/horarios` : target.to
}

/** How to reach a person, for the line under their name: the phone, or the sign-in email of school staff. */
export function contactLine(user: { phone: string | null; email: string | null }): string {
  return user.phone ? formatPhone(user.phone) : (user.email ?? '')
}
