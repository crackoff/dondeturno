import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { useLogout } from '@/api/auth'
import type { Membership } from '@/api/types'
import type { Locale } from '@/i18n/core'
import { useCommonT } from '@/i18n/common'
import { Button, IconAlert, IconPause, MessageScreen, PoweredBy } from '@/ui'

export function NotFoundScreen(): ReactElement {
  const t = useCommonT()
  return (
    <MessageScreen
      tone="warn"
      icon={<IconAlert size={34} strokeWidth={1.8} />}
      title={t('notFound.title')}
      footer={<PoweredBy label={t('app.poweredBy')} />}
      actions={
        <Link to="/" className="flex h-[52px] items-center justify-center rounded-[14px] bg-ac text-[15px] font-semibold text-acfg hover:text-acfg">
          {t('notFound.home')}
        </Link>
      }
    >
      {t('notFound.text')}
    </MessageScreen>
  )
}

export function ErrorScreen({ reset }: ErrorComponentProps): ReactElement {
  const t = useCommonT()
  const router = useRouter()
  return (
    <MessageScreen
      tone="danger"
      icon={<IconAlert size={34} strokeWidth={1.8} />}
      title={t('crash.title')}
      footer={<PoweredBy label={t('app.poweredBy')} />}
      actions={
        <Button
          size="lg"
          block
          onClick={() => {
            reset()
            void router.invalidate()
          }}
        >
          {t('crash.retry')}
        </Button>
      }
    >
      {t('crash.text')}
    </MessageScreen>
  )
}

export interface GymSuspendedProps {
  membership: Membership
  /** Language of the screen: the student's locale, 'es' in the admin panel. */
  locale?: Locale
}

/** Shown instead of the app when the gym of the current membership is suspended (data is kept). */
export function GymSuspended({ membership, locale }: GymSuspendedProps): ReactElement {
  const t = useCommonT(locale)
  const logout = useLogout()
  return (
    <MessageScreen
      tone="warn"
      live
      icon={<IconPause size={34} strokeWidth={1.8} />}
      title={t('suspended.title')}
      footer={<PoweredBy label={t('app.poweredBy')} />}
      actions={
        <Button variant="outline" size="lg" block loading={logout.isPending} onClick={() => logout.mutate()}>
          {t('logout')}
        </Button>
      }
    >
      {t('suspended.text', { gym: membership.gym.name })}
    </MessageScreen>
  )
}
