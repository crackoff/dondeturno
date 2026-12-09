import { useCallback } from 'react'
import { commonCatalog } from '@/i18n/common'
import type { Locale, Messages } from '@/i18n/core'
import { useLocale } from '@/i18n/locale'
import { isApiError } from './client'

function lookup(messages: Messages | undefined, key: string): string | undefined {
  const v = messages?.[key]
  return typeof v === 'string' ? v : undefined
}

/**
 * Text for an error from the API: `error.<code>` from the area's catalog (if given), then from the
 * shared catalog, else a generic message. Areas add their own codes as `'error.capacity_below_bookings': '…'`.
 */
export function apiErrorText(err: unknown, locale: Locale, areaMessages?: Messages): string {
  const common = commonCatalog[locale] as Messages
  const code = isApiError(err) ? err.code : 'unknown'
  const key = `error.${code}`
  return lookup(areaMessages, key) ?? lookup(common, key) ?? lookup(common, 'error.unknown') ?? code
}

/** `apiErrorText` bound to the current UI language (or a fixed one: admin 'es', platform 'en'). */
export function useApiErrorText(areaMessages?: Messages, fixed?: Locale): (err: unknown) => string {
  const current = useLocale()
  const locale = fixed ?? current
  return useCallback((err: unknown) => apiErrorText(err, locale, areaMessages), [locale, areaMessages])
}
