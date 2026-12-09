import { describe, expect, it } from 'vitest'
import { addDays, dateShort, durationBetween, endTime, mondayOf, todayIn, weekdayOf, weekLabel } from './dates'

describe('admin dates', () => {
  it('finds Mondays and weekdays (1 = Monday)', () => {
    expect(mondayOf('2026-12-08')).toBe('2026-12-07')
    expect(mondayOf('2026-12-13')).toBe('2026-12-07')
    expect(mondayOf('2026-12-07')).toBe('2026-12-07')
    expect(weekdayOf('2026-12-13')).toBe(7)
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
  })

  it('labels weeks like the design', () => {
    expect(weekLabel('2026-12-07')).toBe('7 – 13 dic 2026')
    expect(weekLabel('2026-11-30')).toBe('30 nov – 6 dic 2026')
    expect(weekLabel('2026-12-28')).toBe('28 dic 2026 – 3 ene 2027')
  })

  it('formats date-only values without timezone shifts', () => {
    expect(dateShort('2026-12-08')).toBe('mar 8 dic')
  })

  it('computes times and durations', () => {
    expect(endTime('10:00', 90)).toBe('11:30')
    expect(durationBetween('08:00', '10:00')).toBe(120)
    expect(durationBetween('10:00', '09:00')).toBeNull()
    expect(durationBetween('', '09:00')).toBeNull()
  })

  it('uses the gym timezone for today', () => {
    // 02:00 UTC on Dec 9 is still Dec 8 in Montevideo (UTC−3).
    expect(todayIn('America/Montevideo', new Date('2026-12-09T02:00:00Z'))).toBe('2026-12-08')
  })
})
