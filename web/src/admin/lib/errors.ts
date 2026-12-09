// API errors → Spanish text for the admin panel, with the details some codes carry.
import { useApiErrorText } from '@/api/errors'
import { isApiError } from '@/api/client'
import { formatDayShort, formatTime } from '@/i18n/format'
import { adminT as t } from '@/i18n/admin'
import { adminEs } from '@/i18n/admin.es'

export interface AdminErrorInfo {
  message: string
  /** Lines under the message: dates over capacity, students with overlapping classes. */
  items: string[]
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

function when(iso: unknown, tz: string): string {
  if (typeof iso !== 'string') return ''
  return `${formatDayShort(iso, tz, 'es')} ${formatTime(iso, tz, 'es')}`
}

/** Detail lines of `capacity_below_bookings` (`details.sessions`) and `booking_overlap` (`details.students`). */
export function errorItems(err: unknown, tz: string): string[] {
  if (!isApiError(err) || !err.details) return []
  if (err.code === 'capacity_below_bookings' && Array.isArray(err.details.sessions)) {
    return err.details.sessions.filter(isRecord).map((s) =>
      t('classForm.err.capacityItem', { date: when(s.starts_at, tz), n: typeof s.booked_count === 'number' ? s.booked_count : 0 }),
    )
  }
  if (err.code === 'booking_overlap' && Array.isArray(err.details.students)) {
    return err.details.students.filter(isRecord).map((s) => {
      const c = isRecord(s.conflict_with) ? s.conflict_with : {}
      const other = [c.activity_name, when(c.starts_at, tz)].filter((x) => typeof x === 'string' && x).join(' · ')
      return t('classForm.err.overlapItem', { name: String(s.full_name ?? ''), other })
    })
  }
  return []
}

/** `confirmation_required` → number of future bookings that would be cancelled. */
export function futureBookings(err: unknown): number | null {
  if (!isApiError(err, 'confirmation_required')) return null
  const n = err.details?.future_bookings
  return typeof n === 'number' ? n : 0
}

/** (err) → Spanish text: admin codes first, then the shared catalog. */
export function useAdminErrorText(): (err: unknown) => string {
  return useApiErrorText(adminEs, 'es')
}

export function useAdminError(tz: string): (err: unknown) => AdminErrorInfo {
  const text = useAdminErrorText()
  return (err) => {
    const items = errorItems(err, tz)
    let message = text(err)
    if (items.length && isApiError(err, 'capacity_below_bookings')) message = t('classForm.err.capacityBelow')
    if (items.length && isApiError(err, 'booking_overlap')) message = t('classForm.err.overlap')
    return { message, items }
  }
}
