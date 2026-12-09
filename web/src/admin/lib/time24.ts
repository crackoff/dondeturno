// 24-hour time values ("08:00", "18:30") for the admin time fields. Native <input type="time"> follows the
// device locale (AM/PM in some), so the panel uses an hour select (00–23) plus a minute select instead.

/** Minute step of the time fields. */
export const MINUTE_STEP = 5

const pad = (n: number): string => String(n).padStart(2, '0')

/** "00" … "23" */
export const HOURS: readonly string[] = Array.from({ length: 24 }, (_, h) => pad(h))

/** "00", "05", … "55", plus `current` when it is off the step (a class saved at 08:07 keeps its minute). */
export function minuteOptions(current = '', step = MINUTE_STEP): string[] {
  const list = Array.from({ length: Math.ceil(60 / step) }, (_, i) => pad(i * step))
  if (/^[0-5]\d$/.test(current) && !list.includes(current)) list.push(current)
  return list.sort()
}

/** "08:30" → { h: '08', m: '30' }; anything else → empty parts. */
export function splitTime(value: string): { h: string; m: string } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  return match ? { h: match[1] ?? '', m: match[2] ?? '' } : { h: '', m: '' }
}

/** Joins the two selects; a missing minute becomes "00", a missing hour leaves the value empty. */
export function joinTime(h: string, m: string): string {
  if (!/^([01]\d|2[0-3])$/.test(h)) return ''
  return `${h}:${/^[0-5]\d$/.test(m) ? m : '00'}`
}
