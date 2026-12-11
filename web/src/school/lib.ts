// School registration helpers (mirrors internal/signup on the server).
import type { SignupCountry } from '@/api/types'

export const SIGNUP_COUNTRIES: readonly SignupCountry[] = ['UY', 'AR']

/** Each country's time zones as the SchoolRegister board lists them, the default first. */
export const SIGNUP_TIMEZONES: Record<SignupCountry, readonly { tz: string; label: string }[]> = {
  UY: [{ tz: 'America/Montevideo', label: 'Montevideo (GMT−3)' }],
  AR: [
    { tz: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (GMT−3)' },
    { tz: 'America/Argentina/Cordoba', label: 'Córdoba (GMT−3)' },
    { tz: 'America/Argentina/Mendoza', label: 'Mendoza (GMT−3)' },
    { tz: 'America/Argentina/Ushuaia', label: 'Ushuaia (GMT−3)' },
  ],
}

export function isSignupCountry(v: unknown): v is SignupCountry {
  return v === 'UY' || v === 'AR'
}

/** "Yoga Malvín" → "yoga-malvin": lowercase letters and digits joined by dashes, at most 50 characters. */
export function slugify(v: string): string {
  return v
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '')
}

/**
 * slugify while the person types the link: a dash at the end stays ("club-" on the way to "club-sur").
 * The finished value goes through slugify (on blur and on submit).
 */
export function slugifyTyping(v: string): string {
  return v
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 50)
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** A complete address like nombre@tuescuela.com (the server checks it again). */
export function looksLikeEmail(v: string): boolean {
  return EMAIL_RE.test(v.trim())
}

/** Host the school links live on ("dondeturno.app" in production). */
export function siteHost(): string {
  return typeof window === 'undefined' ? 'dondeturno.app' : window.location.host
}
