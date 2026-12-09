import { useMemo } from 'react'
import { createT, type Locale, type TFunction } from './core'
import { commonEn } from './common.en'
import { commonEs, type CommonMessages } from './common.es'
import { useLocale } from './locale'

export const commonCatalog: Record<Locale, CommonMessages> = { es: commonEs, en: commonEn }

export function commonT(locale: Locale): TFunction<CommonMessages> {
  return createT(commonCatalog[locale])
}

/** Shared texts in the current UI language, or in a fixed one (admin: 'es', platform: 'en'). */
export function useCommonT(fixed?: Locale): TFunction<CommonMessages> {
  const current = useLocale()
  const locale = fixed ?? current
  return useMemo(() => commonT(locale), [locale])
}
