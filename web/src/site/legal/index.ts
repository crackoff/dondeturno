import type { Locale } from '@/i18n/core'
import type { LegalDoc } from '@/lib/legalPaths'
import { privacyEn } from './privacy.en'
import { privacyEs } from './privacy.es'
import { refundsEn } from './refunds.en'
import { refundsEs } from './refunds.es'
import { termsEn } from './terms.en'
import { termsEs } from './terms.es'
import type { LegalContent } from './types'

export const LEGAL_CONTENT: Record<Locale, Record<LegalDoc, LegalContent>> = {
  es: { terms: termsEs, privacy: privacyEs, refunds: refundsEs },
  en: { terms: termsEn, privacy: privacyEn, refunds: refundsEn },
}

export type { Block, LegalContent, LegalSection } from './types'
