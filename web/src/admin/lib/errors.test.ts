import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/client'
import { errorItems, futureBookings } from './errors'

describe('admin errors', () => {
  it('lists dates over capacity', () => {
    const err = new ApiError(409, 'capacity_below_bookings', 'x', {
      sessions: [{ session_id: 1, starts_at: '2026-12-08T11:00:00Z', booked_count: 6 }],
    })
    expect(errorItems(err, 'America/Montevideo')).toEqual(['mar 8 dic 08:00 · 6 anotados'])
  })

  it('lists students with overlapping classes', () => {
    const err = new ApiError(409, 'booking_overlap', 'x', {
      students: [
        {
          membership_id: 4,
          full_name: 'Ana Torres',
          session_id: 1,
          starts_at: '2026-12-08T11:00:00Z',
          conflict_with: { session_id: 9, activity_name: 'SUP', gym_name: 'Otro', starts_at: '2026-12-08T12:00:00Z', ends_at: '2026-12-08T14:00:00Z' },
        },
      ],
    })
    expect(errorItems(err, 'America/Montevideo')).toEqual(['Ana Torres (SUP · mar 8 dic 09:00)'])
  })

  it('reads future bookings of confirmation_required', () => {
    expect(futureBookings(new ApiError(409, 'confirmation_required', 'x', { future_bookings: 4 }))).toBe(4)
    expect(futureBookings(new ApiError(409, 'last_admin'))).toBeNull()
  })
})
