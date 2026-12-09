// Where a person goes after signing in, and which memberships they have.
import type { Me, Membership, Role } from '@/api/types'

const AFTER_LOGIN_KEY = 'dt.afterLogin'
const LAST_GYM_KEY = 'dt.gym'

/** Only same-origin app paths; never the auth pages themselves. */
export function isSafeAppPath(path: unknown): path is string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return false
  return !(path === '/login' || path.startsWith('/login?') || path.startsWith('/l/'))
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

/** Start page for a person: student calendar, else their admin panel, else the platform. */
export function homePath(me: Me): string {
  if (me.memberships.some((m) => m.role === 'student')) return '/'
  const staff = me.memberships.find((m) => m.role === 'admin') ?? me.memberships.find((m) => m.role === 'teacher')
  if (staff) return `/admin/${encodeURIComponent(staff.gym.slug)}/horarios`
  if (me.user.is_platform_owner) return '/platform'
  return '/'
}
