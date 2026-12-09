// Test data for the student tests.
import type { Calendar, CalendarSession } from './types'

export const NOW = new Date('2026-12-08T10:00:00Z') // 07:00 in Montevideo

export function session(id: number, over: Partial<CalendarSession> = {}): CalendarSession {
  return {
    id,
    activity: { id: 1, name: `Clase ${id}`, color: '#E5484D' },
    schedule: { id: 1, name: 'Adultos' },
    starts_at: '2026-12-08T11:00:00Z',
    ends_at: '2026-12-08T13:00:00Z',
    duration_min: 120,
    capacity: 8,
    spots_left: 4,
    booked_by_me: false,
    conflict_with: null,
    bookable: true,
    ...over,
  }
}

export function calendar(sessions: CalendarSession[], over: Partial<Calendar> = {}): Calendar {
  return {
    from: '2026-12-07',
    to: '2026-12-13',
    timezone: 'America/Montevideo',
    membership_status: 'active',
    sessions,
    ...over,
  }
}
