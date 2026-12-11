import { describe, expect, it } from 'vitest'
import { commonEn } from './common.en'
import { commonEs } from './common.es'
import { createT } from './core'
import { formatAgendaDay, formatDate, formatDayShort, formatDuration, formatMonthYear, formatTime, formatWeekdayShort, dayKey } from './format'
import { legalEn } from './legal.en'
import { legalEs } from './legal.es'
import { studentEn } from './student.en'
import { studentEs } from './student.es'

describe('createT', () => {
  const t = createT({
    hello: 'Hola',
    left: ({ n }: { n: number }) => (n === 1 ? 'queda 1 lugar' : `quedan ${n} lugares`),
  })

  it('returns plain strings', () => {
    expect(t('hello')).toBe('Hola')
  })

  it('calls message functions with params', () => {
    expect(t('left', { n: 1 })).toBe('queda 1 lugar')
    expect(t('left', { n: 4 })).toBe('quedan 4 lugares')
  })
})

describe('catalogs', () => {
  it('English catalogs have exactly the Spanish keys', () => {
    expect(Object.keys(commonEn).sort()).toEqual(Object.keys(commonEs).sort())
    expect(Object.keys(studentEn).sort()).toEqual(Object.keys(studentEs).sort())
    expect(Object.keys(legalEn).sort()).toEqual(Object.keys(legalEs).sort())
  })
})

describe('format (gym timezone)', () => {
  const tz = 'America/Montevideo' // UTC−3, no DST
  const tue8am = '2026-12-08T11:00:00Z' // Tue 8 Dec 2026, 08:00 in Montevideo

  it('formats 24 h times in the gym timezone', () => {
    expect(formatTime(tue8am, tz, 'es')).toBe('08:00')
    expect(formatTime(tue8am, tz, 'en')).toBe('08:00')
    expect(formatTime('2026-12-08T17:30:00Z', 'America/Sao_Paulo', 'es')).toBe('14:30')
  })

  it('uses the gym day, not the UTC day', () => {
    expect(dayKey('2026-12-09T01:00:00Z', tz)).toBe('2026-12-08')
  })

  it('formats day labels like the design', () => {
    expect(formatDayShort(tue8am, tz, 'es')).toBe('mar 8 dic')
    expect(formatDayShort(tue8am, tz, 'en')).toBe('Tue, Dec 8')
    expect(formatWeekdayShort(tue8am, tz, 'es')).toBe('Mar')
    expect(formatWeekdayShort(tue8am, tz, 'en')).toBe('Tue')
    expect(formatMonthYear(tue8am, tz, 'es')).toBe('Diciembre 2026')
    expect(formatMonthYear(tue8am, tz, 'en')).toBe('December 2026')
    expect(formatDate(tue8am, tz, 'es')).toBe('8 dic 2026')
  })

  it('labels today and tomorrow', () => {
    const now = '2026-12-08T12:00:00Z'
    expect(formatAgendaDay(tue8am, now, tz, 'es')).toBe('Hoy · mar 8 dic')
    expect(formatAgendaDay('2026-12-09T12:00:00Z', now, tz, 'es')).toBe('Mañana · mié 9 dic')
    expect(formatAgendaDay('2026-12-10T12:00:00Z', now, tz, 'en')).toBe('Thu, Dec 10')
  })

  it('formats durations', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(60)).toBe('1 h')
    expect(formatDuration(90)).toBe('1 h 30 min')
    expect(formatDuration(120)).toBe('2 h')
  })
})
