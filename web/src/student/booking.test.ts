import { describe, expect, it } from 'vitest'
import { applyBooking, applyToMyBookings, classButtonState, replaceSession } from './booking'
import { calendar, NOW, session } from './fixtures'

describe('classButtonState', () => {
  it('open when bookable', () => {
    expect(classButtonState(session(1), 'active', NOW)).toBe('open')
  })

  it('booked when booked by me, also on hold', () => {
    expect(classButtonState(session(1, { booked_by_me: true, bookable: false }), 'active', NOW)).toBe('booked')
    expect(classButtonState(session(1, { booked_by_me: true, bookable: false }), 'hold', NOW)).toBe('booked')
  })

  it('bookedPast once the class started', () => {
    const s = session(1, { booked_by_me: true, starts_at: '2026-12-08T09:00:00Z' })
    expect(classButtonState(s, 'active', NOW)).toBe('bookedPast')
  })

  it('full without spots', () => {
    expect(classButtonState(session(1, { spots_left: 0, bookable: false }), 'active', NOW)).toBe('full')
  })

  it('clash wins over full', () => {
    const conflict = { session_id: 2, activity_name: 'SUP', gym_name: 'X', starts_at: '', ends_at: '' }
    expect(classButtonState(session(1, { spots_left: 0, conflict_with: conflict, bookable: false }), 'active', NOW)).toBe('clash')
  })

  it('hold locks every class not booked', () => {
    expect(classButtonState(session(1, { bookable: false }), 'hold', NOW)).toBe('hold')
    expect(classButtonState(session(1, { spots_left: 0, bookable: false }), 'hold', NOW)).toBe('hold')
  })

  it('closed when started or not bookable for another reason', () => {
    expect(classButtonState(session(1, { starts_at: '2026-12-08T09:30:00Z' }), 'active', NOW)).toBe('closed')
    expect(classButtonState(session(1, { bookable: false }), 'active', NOW)).toBe('closed')
  })
})

describe('applyBooking', () => {
  const a = session(1)
  const b = session(2, { starts_at: '2026-12-08T12:00:00Z', ends_at: '2026-12-08T14:00:00Z' }) // overlaps a
  const c = session(3, { starts_at: '2026-12-08T15:00:00Z', ends_at: '2026-12-08T16:00:00Z' }) // free

  it('books: spot taken, others overlapping get the conflict', () => {
    const out = applyBooking(calendar([a, b, c]), 1, true, NOW, 'Náutico')
    const [na, nb, nc] = out.sessions
    expect(na).toMatchObject({ booked_by_me: true, spots_left: 3, bookable: false, conflict_with: null })
    expect(nb?.conflict_with).toMatchObject({ session_id: 1, activity_name: 'Clase 1', gym_name: 'Náutico' })
    expect(nb?.bookable).toBe(false)
    expect(nc).toMatchObject({ conflict_with: null, bookable: true })
  })

  it('cancels: spot back, conflicts cleared', () => {
    const booked = applyBooking(calendar([a, b, c]), 1, true, NOW, 'N')
    const out = applyBooking(booked, 1, false, NOW, 'N')
    expect(out.sessions[0]).toMatchObject({ booked_by_me: false, spots_left: 4, bookable: true, conflict_with: null })
    expect(out.sessions[1]).toMatchObject({ conflict_with: null, bookable: true })
  })

  it('cancel keeps a conflict from another booking that still overlaps', () => {
    const d = session(4, { starts_at: '2026-12-08T12:30:00Z', ends_at: '2026-12-08T13:30:00Z', booked_by_me: true, bookable: false })
    const cal = calendar([a, b, d])
    const booked = applyBooking(cal, 1, true, NOW, 'N')
    const out = applyBooking(booked, 1, false, NOW, 'N')
    expect(out.sessions[1]?.conflict_with?.session_id).toBe(4)
    expect(out.sessions[0]?.conflict_with?.session_id).toBe(4) // the cancelled one overlaps d too
    expect(out.sessions[0]?.bookable).toBe(false)
  })

  it('on hold nothing becomes bookable', () => {
    const cal = calendar([session(1, { booked_by_me: true, bookable: false, spots_left: 3 })], { membership_status: 'hold' })
    expect(applyBooking(cal, 1, false, NOW, 'N').sessions[0]?.bookable).toBe(false)
  })

  it('leaves the calendar alone for unknown or unchanged sessions', () => {
    const cal = calendar([a])
    expect(applyBooking(cal, 99, true, NOW, 'N')).toBe(cal)
    expect(applyBooking(cal, 1, false, NOW, 'N')).toBe(cal)
  })

  it('replaceSession puts the server item in', () => {
    const cal = calendar([a, c])
    const item = { ...a, booked_by_me: true, spots_left: 2 }
    expect(replaceSession(cal, item).sessions[0]).toBe(item)
    expect(replaceSession(cal, session(7))).toBe(cal)
  })
})

describe('applyToMyBookings', () => {
  const existing = {
    id: 10,
    session_id: 3,
    activity: { id: 1, name: 'SUP', color: '#46A758' },
    schedule: { id: 1, name: 'Adultos' },
    starts_at: '2026-12-09T11:00:00Z',
    ends_at: '2026-12-09T13:00:00Z',
    status: 'booked' as const,
    session_status: 'scheduled' as const,
  }

  it('adds a booking in start order with a temporary id', () => {
    const out = applyToMyBookings({ bookings: [existing] }, 1, true, session(1))
    expect(out.bookings.map((b) => b.session_id)).toEqual([1, 3])
    expect(out.bookings[0]?.id).toBe(-1)
  })

  it('removes a cancelled booking', () => {
    expect(applyToMyBookings({ bookings: [existing] }, 3, false).bookings).toEqual([])
  })
})
