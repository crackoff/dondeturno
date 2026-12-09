// Pure booking logic: the state of a class button, and the optimistic cache changes for book / cancel.
// The server stays the source of truth: after every mutation the student queries are refetched.
import type { Calendar, CalendarSession, MembershipStatus, MyBooking, MyBookingList } from './types'

/**
 * open: teal "Anotarme". booked: "Reservado" (tap to cancel). bookedPast: "Reservado", already started.
 * full: "Agotado". clash: gray "Anotarme" (overlaps another booking). hold: gray "Anotarme" with a lock.
 * closed: gray "Anotarme" (started or otherwise not bookable).
 */
export type ClassButtonState = 'open' | 'booked' | 'bookedPast' | 'full' | 'clash' | 'hold' | 'closed'

export function hasStarted(s: Pick<CalendarSession, 'starts_at'>, now: Date): boolean {
  return new Date(s.starts_at).getTime() <= now.getTime()
}

export function classButtonState(s: CalendarSession, membershipStatus: MembershipStatus, now: Date): ClassButtonState {
  if (s.booked_by_me) return hasStarted(s, now) ? 'bookedPast' : 'booked'
  if (membershipStatus === 'hold') return 'hold'
  if (hasStarted(s, now)) return 'closed'
  if (s.conflict_with) return 'clash'
  if (s.spots_left <= 0) return 'full'
  return s.bookable ? 'open' : 'closed'
}

function overlaps(a: Pick<CalendarSession, 'starts_at' | 'ends_at'>, b: Pick<CalendarSession, 'starts_at' | 'ends_at'>): boolean {
  return new Date(a.starts_at).getTime() < new Date(b.ends_at).getTime() && new Date(b.starts_at).getTime() < new Date(a.ends_at).getTime()
}

function isBookable(s: CalendarSession, membershipStatus: MembershipStatus, now: Date): boolean {
  return !s.booked_by_me && membershipStatus === 'active' && !hasStarted(s, now) && s.spots_left > 0 && !s.conflict_with
}

/**
 * Calendar after booking (`booked = true`) or cancelling (`false`) one session, as the server would answer:
 * spots, `booked_by_me`, `bookable`, and the `conflict_with` of the other sessions that overlap it.
 * `gymName` names the gym in the conflicts this creates.
 */
export function applyBooking(cal: Calendar, sessionId: number, booked: boolean, now: Date, gymName: string): Calendar {
  const target = cal.sessions.find((s) => s.id === sessionId)
  if (!target || target.booked_by_me === booked) return cal
  const status = cal.membership_status

  let sessions = cal.sessions.map((s): CalendarSession => {
    if (s.id === sessionId) {
      return {
        ...s,
        booked_by_me: booked,
        spots_left: Math.max(0, s.spots_left + (booked ? -1 : 1)),
        conflict_with: null,
      }
    }
    if (booked && !s.booked_by_me && !s.conflict_with && overlaps(s, target)) {
      return {
        ...s,
        conflict_with: {
          session_id: target.id,
          activity_name: target.activity.name,
          gym_name: gymName,
          starts_at: target.starts_at,
          ends_at: target.ends_at,
        },
      }
    }
    if (!booked && s.conflict_with?.session_id === sessionId) {
      // Another of my bookings in this calendar may still overlap it.
      const other = cal.sessions.find((b) => b.booked_by_me && b.id !== sessionId && overlaps(b, s))
      return {
        ...s,
        conflict_with: other
          ? { session_id: other.id, activity_name: other.activity.name, gym_name: gymName, starts_at: other.starts_at, ends_at: other.ends_at }
          : null,
      }
    }
    return s
  })

  if (!booked) {
    // The cancelled session itself may overlap another of my bookings.
    const self = sessions.find((s) => s.id === sessionId)
    const other = self && sessions.find((b) => b.booked_by_me && b.id !== sessionId && overlaps(b, self))
    if (self && other) {
      sessions = sessions.map((s) =>
        s.id === sessionId
          ? { ...s, conflict_with: { session_id: other.id, activity_name: other.activity.name, gym_name: gymName, starts_at: other.starts_at, ends_at: other.ends_at } }
          : s,
      )
    }
  }

  return { ...cal, sessions: sessions.map((s) => ({ ...s, bookable: isBookable(s, status, now) })) }
}

/** Puts the server's answer for one session into the calendar. */
export function replaceSession(cal: Calendar, item: CalendarSession): Calendar {
  if (!cal.sessions.some((s) => s.id === item.id)) return cal
  return { ...cal, sessions: cal.sessions.map((s) => (s.id === item.id ? item : s)) }
}

/** "Mis turnos" after booking a session (temporary negative id until the refetch) or cancelling one. */
export function applyToMyBookings(list: MyBookingList, sessionId: number, booked: boolean, session?: CalendarSession): MyBookingList {
  if (!booked) return { bookings: list.bookings.filter((b) => b.session_id !== sessionId) }
  if (!session || list.bookings.some((b) => b.session_id === sessionId)) return list
  const entry: MyBooking = {
    id: -sessionId,
    session_id: session.id,
    activity: session.activity,
    schedule: session.schedule,
    starts_at: session.starts_at,
    ends_at: session.ends_at,
    status: 'booked',
    session_status: 'scheduled',
  }
  const bookings = [...list.bookings, entry].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
  return { bookings }
}
