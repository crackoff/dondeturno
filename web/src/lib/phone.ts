// Allowed phone countries. Mirrors the Go constant (internal/phone); both ship in the same binary.
import type { Locale } from '@/i18n/core'

export type CountryCode = 'UY' | 'AR' | 'BR'

export interface CountryInfo {
  code: CountryCode
  flag: string
  dial: string
  placeholder: string
  name: Record<Locale, string>
}

export const COUNTRIES: readonly CountryInfo[] = [
  { code: 'UY', flag: '🇺🇾', dial: '+598', placeholder: '99 123 456', name: { es: 'Uruguay', en: 'Uruguay' } },
  { code: 'AR', flag: '🇦🇷', dial: '+54', placeholder: '11 5555-0142', name: { es: 'Argentina', en: 'Argentina' } },
  { code: 'BR', flag: '🇧🇷', dial: '+55', placeholder: '11 91234-5678', name: { es: 'Brasil', en: 'Brazil' } },
]

export const DEFAULT_COUNTRY: CountryCode = 'UY'

export function isCountryCode(v: unknown): v is CountryCode {
  return v === 'UY' || v === 'AR' || v === 'BR'
}

export function countryInfo(code: CountryCode): CountryInfo {
  return COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0]
}

export function phoneDigits(typed: string): string {
  return typed.replace(/\D/g, '')
}

function group(digits: string, sizes: number[]): string {
  const out: string[] = []
  let i = 0
  for (const s of sizes) {
    if (i >= digits.length) break
    out.push(digits.slice(i, i + s))
    i += s
  }
  if (i < digits.length) out.push(digits.slice(i))
  return out.join(' ')
}

/** WhatsApp chat with this number (opens the app on phones, WhatsApp Web on computers). */
export function whatsAppUrl(e164: string): string {
  return `https://wa.me/${phoneDigits(e164)}`
}

/** E.164 for display: "+598 99 123 456", "+54 9 11 5555-0142", "+55 11 91234-5678". Unknown → unchanged. */
export function formatPhone(e164: string): string {
  const d = phoneDigits(e164)
  if (d.startsWith('598')) return `+598 ${group(d.slice(3), [2, 3, 3])}`
  if (d.startsWith('549') && d.length === 13) return `+54 9 ${d.slice(3, 5)} ${d.slice(5, 9)}-${d.slice(9)}`
  if (d.startsWith('54')) return `+54 ${group(d.slice(2), [1, 2, 4, 4])}`
  if (d.startsWith('55') && d.length === 13) return `+55 ${d.slice(2, 4)} ${d.slice(4, 9)}-${d.slice(9)}`
  if (d.startsWith('55')) return `+55 ${group(d.slice(2), [2, 4, 4])}`
  return e164
}
