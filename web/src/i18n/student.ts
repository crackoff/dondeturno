import { useMemo } from 'react'
import { createT, type Locale, type TFunction } from './core'
import { useLocale } from './locale'
import { studentEn } from './student.en'
import { studentEs, type StudentMessages } from './student.es'

export const studentCatalog: Record<Locale, StudentMessages> = { es: studentEs, en: studentEn }

/** Student texts in the current UI language (Spanish by default, English from the Cuenta menu). */
export function useStudentT(): TFunction<StudentMessages> {
  const locale = useLocale()
  return useMemo(() => createT(studentCatalog[locale]), [locale])
}
