// Date-only ("2026-12-08") and local-time ("08:00") helpers for the admin panel.
// The API sends gym-local dates and HH:MM times, so the grid works on those strings directly.
// A date-only value is formatted as noon UTC in UTC, so no device timezone can shift the day.
import { dayKey, formatDate, formatDayNumber, formatDayShort, formatWeekdayShort } from '@/i18n/format'

export type IsoDate = string

const DAY_MS = 24 * 60 * 60 * 1000

function toUtc(d: IsoDate): Date {
  return new Date(`${d}T12:00:00Z`)
}

function fromUtc(d: Date): IsoDate {
  return d.toISOString().slice(0, 10)
}

export function isIsoDate(v: unknown): v is IsoDate {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toUtc(v).getTime())
}

export function addDays(d: IsoDate, n: number): IsoDate {
  return fromUtc(new Date(toUtc(d).getTime() + n * DAY_MS))
}

/** 1 = Monday … 7 = Sunday (the API's weekday numbers). */
export function weekdayOf(d: IsoDate): number {
  const js = toUtc(d).getUTCDay()
  return js === 0 ? 7 : js
}

/** Monday of the week that contains `d`. */
export function mondayOf(d: IsoDate): IsoDate {
  return addDays(d, 1 - weekdayOf(d))
}

/** The 7 dates Monday…Sunday starting at `monday`. */
export function weekDates(monday: IsoDate): IsoDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** Today in the gym's timezone. */
export function todayIn(tz: string, now: Date = new Date()): IsoDate {
  return dayKey(now, tz)
}

/** Whole days from `a` to `b` (b − a). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / DAY_MS)
}

/** "mar 8 dic" */
export function dateShort(d: IsoDate): string {
  return formatDayShort(toUtc(d), 'UTC', 'es')
}

/** "8 dic 2026" */
export function dateLong(d: IsoDate): string {
  return formatDate(toUtc(d), 'UTC', 'es')
}

/** "Mar" */
export function weekdayShort(d: IsoDate): string {
  return formatWeekdayShort(toUtc(d), 'UTC', 'es')
}

/** "8" */
export function dayNumber(d: IsoDate): string {
  return formatDayNumber(toUtc(d), 'UTC', 'es')
}

/** Week heading: "7 – 13 dic 2026", "30 nov – 6 dic 2026", "28 dic 2026 – 3 ene 2027". */
export function weekLabel(monday: IsoDate): string {
  const sunday = addDays(monday, 6)
  const [y1, m1] = monday.split('-')
  const [y2, m2] = sunday.split('-')
  const end = dateLong(sunday)
  if (y1 !== y2) return `${dateLong(monday)} – ${end}`
  if (m1 !== m2) return `${dateLong(monday).replace(/ \d{4}$/, '')} – ${end}`
  return `${dayNumber(monday)} – ${end}`
}

/** "08:00" → 480 */
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** 480 → "08:00" (wraps past midnight). */
export function minutesToTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** End time of a class from its start and duration. */
export function endTime(start: string, durationMin: number): string {
  return minutesToTime(timeToMinutes(start) + durationMin)
}

/** Duration between two local times; null when the end is not after the start. */
export function durationBetween(start: string, end: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return null
  const d = timeToMinutes(end) - timeToMinutes(start)
  return d > 0 ? d : null
}
