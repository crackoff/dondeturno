// Platform helpers: slug from a name, time zones per country, gym status label.
import type { CountryCode } from '@/lib/phone'

export const TIMEZONES: Record<CountryCode, readonly string[]> = {
  UY: ['America/Montevideo'],
  AR: [
    'America/Argentina/Buenos_Aires',
    'America/Argentina/Cordoba',
    'America/Argentina/Mendoza',
    'America/Argentina/Salta',
    'America/Argentina/Tucuman',
    'America/Argentina/Ushuaia',
  ],
  BR: [
    'America/Sao_Paulo',
    'America/Bahia',
    'America/Fortaleza',
    'America/Recife',
    'America/Belem',
    'America/Manaus',
    'America/Cuiaba',
    'America/Campo_Grande',
    'America/Porto_Velho',
    'America/Boa_Vista',
    'America/Rio_Branco',
    'America/Noronha',
  ],
}

export function defaultTimezone(country: CountryCode): string {
  return TIMEZONES[country][0] ?? 'America/Montevideo'
}

/** Time zones offered for a country, keeping the current one if it is not in the list. */
export function timezoneOptions(country: CountryCode, current?: string): string[] {
  const list = [...TIMEZONES[country]]
  if (current && !list.includes(current)) list.unshift(current)
  return list
}

/** "America/Montevideo (GMT−3)" */
export function timezoneLabel(tz: string, now: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(now)
      .find((p) => p.type === 'timeZoneName')
    return part ? `${tz} (${part.value.replace('-', '−')})` : tz
  } catch {
    return tz
  }
}

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/

/** "Club Náutico Costa" → "club-nautico-costa" (max 50 chars). */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '')
}

export function isValidSlug(slug: string): boolean {
  return slug.length >= 2 && SLUG_RE.test(slug)
}

export type GymStatusKind = 'active' | 'suspended' | 'pending'

/** Suspended wins; an active gym whose admins have never signed in shows "SMS sent". */
export function gymStatusKind(g: { status: 'active' | 'suspended'; admins: { first_login_at: string | null }[] }): GymStatusKind {
  if (g.status === 'suspended') return 'suspended'
  if (g.admins.length > 0 && g.admins.every((a) => a.first_login_at === null)) return 'pending'
  return 'active'
}

/** A self-registered gym is marked "New" for its first 3 days. */
export const NEW_GYM_MS = 3 * 24 * 60 * 60_000

export function isNewSelfGym(g: { origin: 'platform' | 'self'; created_at: string }, now: number = Date.now()): boolean {
  return g.origin === 'self' && now - Date.parse(g.created_at) < NEW_GYM_MS
}

/** "10 Dec" in the gym's time zone (origin line of the gyms table). */
export function shortDay(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short' }).format(new Date(iso))
  } catch {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(iso))
  }
}

export type GymFilter = 'all' | 'self' | 'paid' | 'lapsed'

export function matchesGymFilter(g: { origin: 'platform' | 'self'; logo?: { state: string } }, f: GymFilter): boolean {
  if (f === 'self') return g.origin === 'self'
  if (f === 'paid') return g.logo?.state === 'active'
  if (f === 'lapsed') return g.logo?.state === 'lapsed'
  return true
}
