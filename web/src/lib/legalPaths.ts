// URLs of the legal pages (one per document and language). Spanish is the controlling text; English is a translation.
// Kept in src/lib so the sign-in screens can link to them without loading the legal text.
import type { Locale } from '@/i18n/core'

export type LegalDoc = 'terms' | 'privacy' | 'refunds'

export const LEGAL_DOCS: readonly LegalDoc[] = ['terms', 'privacy', 'refunds']

export const LEGAL_PATHS = {
  es: { terms: '/terminos', privacy: '/privacidad', refunds: '/reembolsos' },
  en: { terms: '/en/terms', privacy: '/en/privacy', refunds: '/en/refunds' },
} as const

export type LegalPath = (typeof LEGAL_PATHS)[Locale][LegalDoc]

export function legalPath(doc: LegalDoc, lang: Locale): LegalPath {
  return LEGAL_PATHS[lang][doc]
}
