// Shared i18n entry. Area translators live next to their catalogs and are imported directly:
//   student:  import { useStudentT } from '@/i18n/student'
//   admin:    import { adminT } from '@/i18n/admin'        (Spanish only)
//   platform: import { platformT } from '@/i18n/platform'  (English only)
export { createT, isLocale, LOCALES, type Locale, type Messages, type MessagesLike, type TFunction } from './core'
export { getLocale, setLocalLocale, useDocumentLang, useLocale } from './locale'
export { commonT, useCommonT } from './common'
export * from './format'
