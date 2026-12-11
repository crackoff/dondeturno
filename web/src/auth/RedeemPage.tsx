import { Link, useNavigate, useParams } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { useRedeem } from '@/api/auth'
import { isApiError } from '@/api/client'
import type { CommonMessages } from '@/i18n/common.es'
import { useCommonT } from '@/i18n/common'
import type { StringKeys } from '@/i18n/core'
import { useDocumentLang, useLocale } from '@/i18n/locale'
import { homePath, takeAfterLogin } from '@/lib/session'
import { AppIcon, Button, IconAlert, MessageScreen, PoweredBy } from '@/ui'

type RedeemError = 'invalid' | 'expired' | 'used' | 'rateLimited' | 'network' | 'other'

const ERROR_TEXT: Record<RedeemError, readonly [StringKeys<CommonMessages>, StringKeys<CommonMessages>]> = {
  invalid: ['redeem.err.invalid.title', 'redeem.err.invalid.text'],
  expired: ['redeem.err.expired.title', 'redeem.err.expired.text'],
  used: ['redeem.err.used.title', 'redeem.err.used.text'],
  rateLimited: ['redeem.err.rateLimited.title', 'redeem.err.rateLimited.text'],
  network: ['redeem.err.network.title', 'redeem.err.network.text'],
  other: ['redeem.err.other.title', 'redeem.err.other.text'],
}

function toRedeemError(err: unknown): RedeemError {
  if (!isApiError(err)) return 'other'
  switch (err.code) {
    case 'code_invalid':
    case 'validation_failed':
    case 'bad_request':
      return 'invalid'
    case 'link_expired':
      return 'expired'
    case 'link_used':
      return 'used'
    case 'rate_limited':
      return 'rateLimited'
    case 'network':
      return 'network'
    default:
      return 'other'
  }
}

/** An expired or used email link (school staff): their screen is SchoolSignInExpired on /escuela. */
function isEmailLinkGone(err: unknown): boolean {
  return isApiError(err) && (err.code === 'link_expired' || err.code === 'link_used') && err.details?.channel === 'email'
}

const linkButtonClass =
  'flex h-[54px] items-center justify-center rounded-[14px] bg-ac text-base font-semibold text-acfg hover:text-acfg'

/**
 * /l/$code — the SMS or email link. Opening the page never uses the code: link previews in SMS and messenger
 * apps fetch it too. The person taps "Entrar", the page POSTs the code, then goes to their start page.
 * An expired or used email link goes to the school sign-in's "Este link ya no sirve".
 */
export function RedeemPage(): ReactElement {
  const locale = useLocale()
  const t = useCommonT()
  useDocumentLang(locale)
  const { code } = useParams({ strict: false })
  const navigate = useNavigate()
  const redeem = useRedeem()
  const footer = <PoweredBy label={t('app.poweredBy')} />

  const submit = (): void => {
    redeem.mutate(code ?? '', {
      onSuccess: (me) => {
        void navigate({ href: takeAfterLogin() ?? homePath(me), replace: true })
      },
      onError: (err) => {
        if (isEmailLinkGone(err)) void navigate({ to: '/escuela', search: { link: 'expired' }, replace: true })
      },
    })
  }

  // Still busy while going to the next page (success, or an expired email link on its way to /escuela).
  const busy = redeem.isPending || redeem.isSuccess || redeem.isError

  if (redeem.isError && !isEmailLinkGone(redeem.error)) {
    const kind = toRedeemError(redeem.error)
    const [title, text] = ERROR_TEXT[kind]
    const canRetry = kind === 'network' || kind === 'other' || kind === 'rateLimited'
    return (
      <MessageScreen
        tone={kind === 'expired' || kind === 'used' ? 'warn' : 'danger'}
        icon={<IconAlert size={34} strokeWidth={1.8} />}
        title={t(title)}
        footer={footer}
        live
        actions={
          canRetry ? (
            <>
              <Button size="lg" block loading={redeem.isPending} onClick={submit}>
                {t('redeem.retry')}
              </Button>
              <Link to="/login" className="flex h-12 items-center justify-center rounded-[14px] text-[15px] font-semibold text-ac">
                {t('redeem.newLink')}
              </Link>
            </>
          ) : (
            <Link to="/login" replace className={linkButtonClass}>
              {t('redeem.newLink')}
            </Link>
          )
        }
      >
        {t(text)}
      </MessageScreen>
    )
  }

  return (
    <MessageScreen
      art={<AppIcon size={76} shadow />}
      title={t('redeem.title')}
      footer={footer}
      actions={
        <Button size="lg" block loading={busy} onClick={submit}>
          {busy ? t('redeem.submitting') : t('redeem.submit')}
        </Button>
      }
    >
      {t('redeem.text')}
    </MessageScreen>
  )
}
