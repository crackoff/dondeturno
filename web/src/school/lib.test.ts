import { describe, expect, it } from 'vitest'
import { schoolEs } from '@/i18n/school.es'
import { isSignupCountry, looksLikeEmail, SIGNUP_TIMEZONES, slugify, slugifyTyping } from './lib'
import { validateSchoolSignInSearch } from './search'

describe('school registration helpers', () => {
  it('builds the school link from the name like the board', () => {
    expect(slugify('Yoga Malvín')).toBe('yoga-malvin')
    expect(slugify('  Ñandú & Cía. ')).toBe('nandu-cia')
    expect(slugify('Fuerza Box')).toBe('fuerza-box')
    expect(slugify('a'.repeat(70))).toHaveLength(50)
  })

  it('keeps the dash being typed in the link, and drops it when finished', () => {
    expect(slugifyTyping('club-')).toBe('club-')
    expect(slugifyTyping('club ')).toBe('club-')
    expect(slugifyTyping('club-sur')).toBe('club-sur')
    expect(slugifyTyping('-Club')).toBe('club')
    expect(slugify(slugifyTyping('club-'))).toBe('club')
  })

  it('checks emails like the sign-in board', () => {
    expect(looksLikeEmail('valentina@yogamalvin.uy')).toBe(true)
    expect(looksLikeEmail(' valentina@yogamalvin.uy ')).toBe(true)
    expect(looksLikeEmail('valentina@yogamalvin')).toBe(false)
    expect(looksLikeEmail('')).toBe(false)
  })

  it('offers only Uruguay and Argentina, default zone first', () => {
    expect(isSignupCountry('UY')).toBe(true)
    expect(isSignupCountry('BR')).toBe(false)
    expect(SIGNUP_TIMEZONES.UY.map((z) => z.tz)).toEqual(['America/Montevideo'])
    expect(SIGNUP_TIMEZONES.AR[0]?.tz).toBe('America/Argentina/Buenos_Aires')
    expect(SIGNUP_TIMEZONES.AR.map((z) => z.label)).toEqual(['Buenos Aires (GMT−3)', 'Córdoba (GMT−3)', 'Mendoza (GMT−3)', 'Ushuaia (GMT−3)'])
  })

  it('reads the sign-in search params', () => {
    expect(validateSchoolSignInSearch({ error: 'oauth_unverified' })).toEqual({ error: 'oauth_unverified' })
    expect(validateSchoolSignInSearch({ link: 'expired' })).toEqual({ link: 'expired' })
    expect(validateSchoolSignInSearch({ link: 'x', other: 1 })).toEqual({})
  })

  it('uses "escuela" in the new screens', () => {
    expect(schoolEs['signIn.title']).toBe('Ingresá a tu escuela')
    expect(schoolEs['register.submit']).toBe('Crear mi escuela')
  })
})
