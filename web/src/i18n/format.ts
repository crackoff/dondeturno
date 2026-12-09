// Dates and times through Intl, always in the gym's timezone (never the device's).
// Spanish uses es-UY, English uses en. All functions accept a Date or an RFC 3339 string.
import type { Locale } from './core'

export type DateInput = Date | string | number

export function intlLocale(locale: Locale): string {
  return locale === 'es' ? 'es-UY' : 'en'
}

function toDate(d: DateInput): Date {
  return d instanceof Date ? d : new Date(d)
}

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase() + s.slice(1)
}

function stripDot(s: string): string {
  return s.replace(/\.$/, '')
}

function parts(d: DateInput, tz: string, locale: Locale, opts: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of new Intl.DateTimeFormat(intlLocale(locale), { ...opts, timeZone: tz }).formatToParts(toDate(d))) {
    out[p.type] = p.value
  }
  return out
}

/** "08:00" (24 h in both languages, as in the design). */
export function formatTime(d: DateInput, tz: string, locale: Locale): string {
  const p = parts(d, tz, locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${p.hour ?? '00'}:${p.minute ?? '00'}`
}

/** "08:00–10:00" */
export function formatTimeRange(from: DateInput, to: DateInput, tz: string, locale: Locale): string {
  return `${formatTime(from, tz, locale)}–${formatTime(to, tz, locale)}`
}

/** Week strip label: "Mar" / "Tue". */
export function formatWeekdayShort(d: DateInput, tz: string, locale: Locale): string {
  return capitalize(stripDot(parts(d, tz, locale, { weekday: 'short' }).weekday ?? ''))
}

/** Day of month: "8". */
export function formatDayNumber(d: DateInput, tz: string, locale: Locale): string {
  return parts(d, tz, locale, { day: 'numeric' }).day ?? ''
}

/** "mar 8 dic" / "Tue, Dec 8". */
export function formatDayShort(d: DateInput, tz: string, locale: Locale): string {
  const p = parts(d, tz, locale, { weekday: 'short', day: 'numeric', month: 'short' })
  const wd = stripDot(p.weekday ?? '')
  const month = stripDot(p.month ?? '')
  return locale === 'es' ? `${wd} ${p.day} ${month}` : `${wd}, ${month} ${p.day}`
}

/** "8 dic 2026" / "Dec 8, 2026". */
export function formatDate(d: DateInput, tz: string, locale: Locale): string {
  const p = parts(d, tz, locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const month = stripDot(p.month ?? '')
  return locale === 'es' ? `${p.day} ${month} ${p.year}` : `${month} ${p.day}, ${p.year}`
}

/** "Diciembre 2026" / "December 2026". */
export function formatMonthYear(d: DateInput, tz: string, locale: Locale): string {
  const p = parts(d, tz, locale, { month: 'long', year: 'numeric' })
  return `${capitalize(p.month ?? '')} ${p.year ?? ''}`
}

/** Calendar day in the gym's timezone: "2026-12-08". Use it to group and compare days. */
export function dayKey(d: DateInput, tz: string): string {
  const p = parts(d, tz, 'en', { year: 'numeric', month: '2-digit', day: '2-digit' })
  return `${p.year}-${p.month}-${p.day}`
}

const RELATIVE: Record<Locale, { today: string; tomorrow: string }> = {
  es: { today: 'Hoy', tomorrow: 'Mañana' },
  en: { today: 'Today', tomorrow: 'Tomorrow' },
}

/** Agenda heading: "Hoy · mar 8 dic", "Mañana · mié 9 dic", "jue 10 dic". */
export function formatAgendaDay(d: DateInput, now: DateInput, tz: string, locale: Locale): string {
  const label = formatDayShort(d, tz, locale)
  const key = dayKey(d, tz)
  const today = dayKey(now, tz)
  const tomorrow = dayKey(toDate(now).getTime() + 24 * 60 * 60 * 1000, tz)
  if (key === today) return `${RELATIVE[locale].today} · ${label}`
  if (key === tomorrow) return `${RELATIVE[locale].tomorrow} · ${label}`
  return label
}

/** "45 min", "1 h", "1 h 30 min", "2 h" (same in both languages). */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  if (m === 0) return `${h} h`
  return `${h} h ${m} min`
}
