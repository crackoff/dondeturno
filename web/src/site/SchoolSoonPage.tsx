// `/escuela`: where "Registrar mi escuela" and "Entrar a mi escuela" lead (SchoolSignIn artboards).
// School sign-in and registration are not built yet, so this screen says so honestly instead of a dead link.
import { Link } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { LegalLinks } from '@/app/LegalLinks'
import { useDocumentLang } from '@/i18n/locale'
import { siteT as t } from '@/i18n/site'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { IconClock, MessageScreen, PoweredBy } from '@/ui'
import { CONTACT_EMAIL } from './config'

export function SchoolSoonPage(): ReactElement {
  useDocumentLang('es')
  useDocumentTitle(t('soon.meta'))
  return (
    <MessageScreen
      icon={<IconClock size={34} />}
      title={t('soon.title')}
      footer={
        <div className="flex flex-col gap-3">
          <LegalLinks lang="es" />
          <PoweredBy label="Funciona con" />
        </div>
      }
      actions={
        <>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="flex h-[52px] items-center justify-center rounded-[14px] bg-ac text-[15px] font-semibold text-acfg hover:text-acfg"
          >
            {t('soon.mail')}
          </a>
          <Link
            to="/login"
            className="box-border flex h-[52px] items-center justify-center rounded-[14px] border border-bd bg-sf text-[15px] font-semibold text-tx hover:text-tx"
          >
            {t('soon.student')}
          </Link>
          <Link to="/" className="flex h-12 items-center justify-center rounded-[14px] text-[15px] font-semibold">
            {t('soon.home')}
          </Link>
        </>
      }
    >
      {t('soon.text')}
      <br />
      <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold">
        {CONTACT_EMAIL}
      </a>
    </MessageScreen>
  )
}
