// Gym-local calendar days as "YYYY-MM-DD" keys (the API's `date` format). Arithmetic runs on UTC dates, so it
// never depends on the device's timezone; "today" comes from `dayKey(now, gym.timezone)`.
import type { Locale } from '@/i18n/core'
import { dayKey, formatDayNumber, formatDayShort, formatMonthYear, formatWeekdayShort } from '@/i18n/format'

export type DayKey = string

const DAY_MS = 24 * 60 * 60 * 1000

/** Noon UTC of the day: format it with timeZone 'UTC' to get that day's names. */
export function dayDate(key: DayKey): Date {
  return new Date(`${key}T12:00:00Z`)
}

export function addDays(key: DayKey, n: number): DayKey {
  return new Date(dayDate(key).getTime() + n * DAY_MS).toISOString().slice(0, 10)
}

/** Monday of the week that contains the day. */
export function weekStart(key: DayKey): DayKey {
  const weekday = (dayDate(key).getUTCDay() + 6) % 7 // 0 = Monday … 6 = Sunday
  return addDays(key, -weekday)
}

/** The 7 days (Monday … Sunday) of the week that contains the day. */
export function weekDays(key: DayKey): DayKey[] {
  const start = weekStart(key)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function weekdayShort(key: DayKey, locale: Locale): string {
  return formatWeekdayShort(dayDate(key), 'UTC', locale)
}

export function dayNumber(key: DayKey, locale: Locale): string {
  return formatDayNumber(dayDate(key), 'UTC', locale)
}

export function monthYear(key: DayKey, locale: Locale): string {
  return formatMonthYear(dayDate(key), 'UTC', locale)
}

/** "Hoy · mar 8 dic", "Mañana · mié 9 dic", "jue 10 dic" (words for today/tomorrow come from the catalog). */
export function dayLabel(key: DayKey, today: DayKey, locale: Locale, words: { today: string; tomorrow: string }): string {
  const label = formatDayShort(dayDate(key), 'UTC', locale)
  if (key === today) return `${words.today} · ${label}`
  if (key === addDays(today, 1)) return `${words.tomorrow} · ${label}`
  return label
}

export interface DayGroup<T> {
  day: DayKey
  items: T[]
}

/** Groups items (sorted by start) by gym-local day. */
export function groupByDay<T extends { starts_at: string }>(items: readonly T[], tz: string): DayGroup<T>[] {
  const groups: DayGroup<T>[] = []
  for (const item of items) {
    const day = dayKey(item.starts_at, tz)
    const last = groups[groups.length - 1]
    if (last && last.day === day) last.items.push(item)
    else groups.push({ day, items: [item] })
  }
  return groups
}
