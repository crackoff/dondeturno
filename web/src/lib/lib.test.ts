import { describe, expect, it } from 'vitest'
import type { Me, Membership } from '@/api/types'
import { initials } from './initials'
import { countryInfo, formatPhone, whatsAppUrl } from './phone'
import { contactLine, findStaffMembership, homePath, isSafeAppPath, panelLinks, rememberAfterLogin, staffGyms, takeAfterLogin } from './session'

const gym = (slug: string): Membership['gym'] => ({
  id: slug.length,
  slug,
  name: slug,
  color: '#0A6E69',
  country: 'UY',
  timezone: 'America/Montevideo',
  status: 'active',
  logo_url: null,
})

const member = (id: number, role: Membership['role'], slug: string): Membership => ({
  id,
  role,
  status: 'active',
  full_name: 'Ana Pérez',
  gym: gym(slug),
})

const me = (memberships: Membership[], owner = false, email: string | null = null): Me => ({
  user: {
    id: 1,
    phone: email ? null : '+59899123456',
    email,
    email_verified: email !== null,
    photo_url: null,
    locale: 'es',
    is_platform_owner: owner,
  },
  memberships,
})

describe('phone', () => {
  it('has the design placeholders', () => {
    expect(countryInfo('UY')).toMatchObject({ dial: '+598', placeholder: '99 123 456' })
    expect(countryInfo('AR')).toMatchObject({ dial: '+54', placeholder: '11 5555-0142' })
    expect(countryInfo('BR')).toMatchObject({ dial: '+55', placeholder: '11 91234-5678' })
  })

  it('formats E.164 for display', () => {
    expect(formatPhone('+59899123456')).toBe('+598 99 123 456')
    expect(formatPhone('+5491155550142')).toBe('+54 9 11 5555-0142')
    expect(formatPhone('+5511912345678')).toBe('+55 11 91234-5678')
    expect(whatsAppUrl('+59891916049')).toBe('https://wa.me/59891916049')
  })
})

describe('initials', () => {
  it('builds monograms', () => {
    expect(initials('Laura Martín')).toBe('LM')
    expect(initials('Club de Remo Delta', 'place')).toBe('RD')
    expect(initials('Escuela de Surf Punta Brava', 'place')).toBe('PB')
    expect(initials('Náutico Ribera', 'place')).toBe('NR')
  })
})

describe('session', () => {
  it('sends people to their start page', () => {
    expect(homePath(me([member(1, 'student', 'a'), member(2, 'admin', 'b')]))).toBe('/')
    expect(homePath(me([member(2, 'teacher', 'b'), member(3, 'admin', 'c')]))).toBe('/admin/c/horarios')
    expect(homePath(me([], true))).toBe('/platform')
  })

  it('sends school staff without a school to the registration form', () => {
    expect(homePath(me([], false, 'valentina@yogamalvin.uy'))).toBe('/escuela/nueva')
    expect(homePath(me([member(2, 'admin', 'yoga-malvin')], false, 'valentina@yogamalvin.uy'))).toBe('/admin/yoga-malvin/horarios')
    // A phone user without memberships keeps the student start page.
    expect(homePath(me([]))).toBe('/')
  })

  it('shows the phone, or the email of school staff', () => {
    expect(contactLine({ phone: '+59899123456', email: null })).toBe('+598 99 123 456')
    expect(contactLine({ phone: null, email: 'valentina@yogamalvin.uy' })).toBe('valentina@yogamalvin.uy')
    expect(contactLine({ phone: null, email: null })).toBe('')
  })

  it('prefers the admin membership of a gym', () => {
    const m = me([member(1, 'teacher', 'a'), member(2, 'admin', 'a'), member(3, 'admin', 'b')])
    expect(findStaffMembership(m, 'a')?.id).toBe(2)
    expect(findStaffMembership(m, 'x')).toBeUndefined()
  })

  it('lists one staff membership per gym, admin first', () => {
    const m = me([member(1, 'teacher', 'a'), member(2, 'student', 'a'), member(3, 'admin', 'a'), member(4, 'teacher', 'bb')])
    expect(staffGyms(m).map((x) => x.id)).toEqual([3, 4])
  })

  it('offers panel links only for roles the person has', () => {
    expect(panelLinks(me([member(1, 'student', 'a')]))).toEqual({ student: true, staff: [], owner: false })
    const all = panelLinks(me([member(1, 'student', 'a'), member(2, 'admin', 'a')], true))
    expect(all.student).toBe(true)
    expect(all.owner).toBe(true)
    expect(all.staff.map((x) => x.id)).toEqual([2])
    const staffOnly = panelLinks(me([member(5, 'teacher', 'b')]))
    expect(staffOnly.student).toBe(false)
    expect(staffOnly.owner).toBe(false)
    expect(staffOnly.staff.map((x) => x.gym.slug)).toEqual(['b'])
  })

  it('accepts only same-origin app paths after login', () => {
    expect(isSafeAppPath('/admin/a/horarios')).toBe(true)
    expect(isSafeAppPath('//evil.example')).toBe(false)
    expect(isSafeAppPath('https://evil.example')).toBe(false)
    expect(isSafeAppPath('/l/K7Q2X9PM')).toBe(false)
    expect(isSafeAppPath('/escuela')).toBe(false)
    expect(isSafeAppPath('/escuela/nueva')).toBe(true)
    rememberAfterLogin('/admin/a/estudiantes')
    expect(takeAfterLogin()).toBe('/admin/a/estudiantes')
    expect(takeAfterLogin()).toBeNull()
  })
})
