import { describe, expect, it } from 'vitest'
import { HOURS, joinTime, minuteOptions, splitTime } from './time24'

describe('24-hour time values', () => {
  it('lists 00–23 hours and 5-minute steps', () => {
    expect(HOURS).toHaveLength(24)
    expect(HOURS[0]).toBe('00')
    expect(HOURS.at(-1)).toBe('23')
    expect(minuteOptions()).toEqual(['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'])
  })

  it('keeps an off-step minute of a saved class', () => {
    expect(minuteOptions('07')).toContain('07')
    expect(minuteOptions('07').indexOf('07')).toBe(2)
    expect(minuteOptions('30')).toHaveLength(12)
    expect(minuteOptions('99')).toHaveLength(12)
  })

  it('splits and joins HH:MM', () => {
    expect(splitTime('18:30')).toEqual({ h: '18', m: '30' })
    expect(splitTime('8:30')).toEqual({ h: '', m: '' })
    expect(splitTime('24:00')).toEqual({ h: '', m: '' })
    expect(joinTime('08', '05')).toBe('08:05')
    expect(joinTime('21', '')).toBe('21:00')
    expect(joinTime('', '30')).toBe('')
  })
})
