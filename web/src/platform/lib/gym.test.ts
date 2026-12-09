import { describe, expect, it } from 'vitest'
import { defaultTimezone, gymStatusKind, isValidSlug, slugify, timezoneLabel, timezoneOptions } from './gym'

describe('platform gym helpers', () => {
  it('builds slugs from names', () => {
    expect(slugify('Club Náutico Costa')).toBe('club-nautico-costa')
    expect(slugify('  Fuerza  Box!! ')).toBe('fuerza-box')
    expect(slugify('São Paulo – Ação')).toBe('sao-paulo-acao')
    expect(isValidSlug('ribera')).toBe(true)
    expect(isValidSlug('-ribera')).toBe(false)
    expect(isValidSlug('a')).toBe(false)
  })

  it('offers time zones per country', () => {
    expect(defaultTimezone('UY')).toBe('America/Montevideo')
    expect(defaultTimezone('AR')).toBe('America/Argentina/Buenos_Aires')
    expect(timezoneOptions('BR')[0]).toBe('America/Sao_Paulo')
    expect(timezoneOptions('UY', 'Europe/Madrid')).toEqual(['Europe/Madrid', 'America/Montevideo'])
    expect(timezoneLabel('America/Montevideo', new Date('2026-12-08T12:00:00Z'))).toBe('America/Montevideo (GMT−3)')
  })

  it('derives the status shown in the list', () => {
    const signedIn = { first_login_at: '2026-12-01T10:00:00Z' }
    const pending = { first_login_at: null }
    expect(gymStatusKind({ status: 'suspended', admins: [signedIn] })).toBe('suspended')
    expect(gymStatusKind({ status: 'active', admins: [pending] })).toBe('pending')
    expect(gymStatusKind({ status: 'active', admins: [pending, signedIn] })).toBe('active')
    expect(gymStatusKind({ status: 'active', admins: [] })).toBe('active')
  })
})
