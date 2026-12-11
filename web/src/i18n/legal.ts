import { createT, type Locale, type TFunction } from './core'
import { legalEn } from './legal.en'
import { legalEs, type LegalMessages } from './legal.es'

export function legalT(lang: Locale): TFunction<LegalMessages> {
  return createT(lang === 'en' ? legalEn : legalEs)
}
