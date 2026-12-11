// "Términos · Privacidad" row under the sign-in screens (SchoolSignIn artboard), in the language of the screen.
import { Link } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import type { Locale } from '@/i18n/core'
import { useCommonT } from '@/i18n/common'
import { legalPath } from '@/lib/legalPaths'

const linkClass = 'flex min-h-8 items-center font-medium text-tx3 hover:text-tx'

export function LegalLinks({ lang }: { lang: Locale }): ReactElement {
  const t = useCommonT(lang)
  return (
    <nav aria-label={t('legal.nav')} className="flex items-center justify-center gap-2 text-xs text-tx3">
      <Link to={legalPath('terms', lang)} className={linkClass}>
        {t('legal.terms')}
      </Link>
      <span aria-hidden="true">·</span>
      <Link to={legalPath('privacy', lang)} className={linkClass}>
        {t('legal.privacy')}
      </Link>
    </nav>
  )
}
