import type { Locale } from '@/i18n/core'

const LOCALE_TAG: Record<Locale, string> = { es: 'es-UY', en: 'en' }

/** `2026-12-10` → "10 de diciembre de 2026" / "December 10, 2026". */
export function formatLegalDate(iso: string, lang: Locale): string {
  return new Intl.DateTimeFormat(LOCALE_TAG[lang], { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
}
