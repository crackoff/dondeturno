import { describe, expect, it } from 'vitest'
import { addDays, dayLabel, dayNumber, groupByDay, monthYear, weekDays, weekStart, weekdayShort } from './dates'

describe('dates', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-08')).toBe('2026-12-07') // Tuesday
    expect(weekStart('2026-12-13')).toBe('2026-12-07') // Sunday
    expect(weekStart('2026-12-07')).toBe('2026-12-07')
    expect(weekDays('2026-12-10')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
  })

  it('names days in both languages', () => {
    expect(weekdayShort('2026-12-08', 'es')).toBe('Mar')
    expect(weekdayShort('2026-12-08', 'en')).toBe('Tue')
    expect(dayNumber('2026-12-08', 'es')).toBe('8')
    expect(monthYear('2026-12-08', 'es')).toBe('Diciembre 2026')
    expect(monthYear('2026-12-08', 'en')).toBe('December 2026')
  })

  it('labels today and tomorrow', () => {
    const w = { today: 'Hoy', tomorrow: 'Mañana' }
    expect(dayLabel('2026-12-08', '2026-12-08', 'es', w)).toBe('Hoy · mar 8 dic')
    expect(dayLabel('2026-12-09', '2026-12-08', 'es', w)).toBe('Mañana · mié 9 dic')
    expect(dayLabel('2026-12-10', '2026-12-08', 'es', w)).toBe('jue 10 dic')
    expect(dayLabel('2026-12-10', '2026-12-08', 'en', { today: 'Today', tomorrow: 'Tomorrow' })).toBe('Thu, Dec 10')
  })

  it('groups by the gym-local day', () => {
    const items = [
      { id: 1, starts_at: '2026-12-08T11:00:00Z' },
      { id: 2, starts_at: '2026-12-09T02:00:00Z' }, // 23:00 on the 8th in Montevideo
      { id: 3, starts_at: '2026-12-09T11:00:00Z' },
    ]
    const groups = groupByDay(items, 'America/Montevideo')
    expect(groups.map((g) => [g.day, g.items.map((i) => i.id)])).toEqual([
      ['2026-12-08', [1, 2]],
      ['2026-12-09', [3]],
    ])
  })
})
