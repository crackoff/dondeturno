// /escuela — school staff sign-in: Google or an email link (SchoolSignIn, SchoolSignInSent, SchoolSignInExpired).
import { useSearch } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react'
import { useAuthOptions, useRequestEmailLink } from '@/api/auth'
import { LegalLinks } from '@/app/LegalLinks'
import { isApiError } from '@/api/client'
import { schoolT as t } from '@/i18n/school'
import type { SchoolMessages } from '@/i18n/school.es'
import type { StringKeys } from '@/i18n/core'
import { useDocumentLang } from '@/i18n/locale'
import { Alert, AppIcon, AuthLayout, Button, IconChevronRight, toast } from '@/ui'
import { GoogleButton } from './GoogleButton'
import { looksLikeEmail } from './lib'
import type { SchoolSignInSearch } from './search'
import { Turnstile } from './Turnstile'

const RESEND_SECONDS = 60


type SignInError = 'empty' | 'invalid' | 'captcha' | 'rateLimited' | 'network' | 'other' | 'oauth' | 'oauthUnverified' | 'oauthEmail'

const ERROR_TEXT: Record<SignInError, readonly [StringKeys<SchoolMessages>, StringKeys<SchoolMessages>]> = {
  empty: ['signIn.err.empty.title', 'signIn.err.empty.text'],
  invalid: ['signIn.err.invalid.title', 'signIn.err.invalid.text'],
  captcha: ['signIn.err.captcha.title', 'signIn.err.captcha.text'],
  rateLimited: ['signIn.err.rateLimited.title', 'signIn.err.rateLimited.text'],
  network: ['signIn.err.network.title', 'signIn.err.network.text'],
  other: ['signIn.err.other.title', 'signIn.err.other.text'],
  oauth: ['signIn.err.oauth.title', 'signIn.err.oauth.text'],
  oauthUnverified: ['signIn.err.oauthUnverified.title', 'signIn.err.oauthUnverified.text'],
  oauthEmail: ['signIn.err.oauthEmail.title', 'signIn.err.oauthEmail.text'],
}

function toSignInError(err: unknown): SignInError {
  if (!isApiError(err)) return 'other'
  switch (err.code) {
    case 'email_invalid':
    case 'validation_failed':
      return 'invalid'
    case 'captcha_failed':
      return 'captcha'
    case 'rate_limited':
      return 'rateLimited'
    case 'network':
      return 'network'
    default:
      return 'other'
  }
}

function oauthError(code: string | undefined): SignInError | null {
  if (code === 'oauth_unverified') return 'oauthUnverified'
  if (code === 'oauth_email') return 'oauthEmail'
  if (code === 'rate_limited') return 'rateLimited'
  if (code) return 'oauth'
  return null
}

/** Seconds left until `until` (epoch ms), ticking every second while > 0. */
function useSecondsLeft(until: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until <= Date.now()) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [until])
  return Math.max(0, Math.ceil((until - now) / 1000))
}

function mmss(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function IconMailCheck({ size = 34 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11V8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h7" />
      <path d="M3.5 7.5l8.5 6 8.5-6" />
      <path d="M15.5 17.5l2.2 2.2 4-4.2" />
    </svg>
  )
}

function IconClock({ size = 34 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}

function IconPhone({ size = 18 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18h2" />
    </svg>
  )
}

/** Round icon, title and text of the Sent and Expired steps. */
function StepMessage({ tone, icon, title, children, role }: { tone: 'accent' | 'warn'; icon: ReactElement; title: string; children: ReactElement; role: 'status' | 'alert' }): ReactElement {
  return (
    <div role={role} className="flex flex-col items-center gap-[18px] text-center">
      <span aria-hidden="true" className={tone === 'accent' ? 'flex size-[72px] items-center justify-center rounded-full bg-acs text-ac' : 'flex size-[72px] items-center justify-center rounded-full bg-wbg text-wtx'}>
        {icon}
      </span>
      <div>
        <h1 className="m-0 mb-2 text-[26px] leading-[1.2] font-bold">{title}</h1>
        {children}
      </div>
    </div>
  )
}

export function SchoolSignInPage(): ReactElement {
  useDocumentLang('es')
  const search = useSearch({ strict: false }) as SchoolSignInSearch
  const optionsQuery = useAuthOptions()
  const options = optionsQuery.data
  const request = useRequestEmailLink()
  const input = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState<'enter' | 'sent' | 'expired'>(search.link === 'expired' ? 'expired' : 'enter')
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [error, setError] = useState<SignInError | null>(() => oauthError(search.error))
  const [token, setToken] = useState('')
  const [captchaRound, setCaptchaRound] = useState(0)
  const [resendAt, setResendAt] = useState(0)
  const secondsLeft = Math.min(RESEND_SECONDS, useSecondsLeft(resendAt))

  // The error and link flags stay in the address: the route guard lets the page show while they are there
  // (without them it sends signed-in staff on, which would hide "Este link ya no sirve" and Google errors).

  const siteKey = options?.turnstile_site_key ?? null
  const showGoogle = options === undefined || options.providers.includes('google')
  // Off on servers without the email provider or Turnstile (the endpoint answers 503 there).
  const showEmail = options === undefined || options.email_link
  // Registration not open yet, or nothing to sign in with: say so instead of an empty form.
  const closed = options !== undefined && (!options.school_signup || (!options.email_link && !showGoogle))

  const send = (to: string, onDone: () => void, onFail: (err: unknown) => void): void => {
    request.mutate(
      { email: to, ...(siteKey ? { turnstile_token: token } : {}) },
      {
        onSuccess: onDone,
        onError: onFail,
        // Turnstile tokens are single use.
        onSettled: () => {
          if (siteKey) setCaptchaRound((n) => n + 1)
        },
      },
    )
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault()
    if (request.isPending) return
    const v = email.trim()
    if (!v) {
      setError('empty')
      input.current?.focus()
      return
    }
    if (!looksLikeEmail(v)) {
      setError('invalid')
      input.current?.focus()
      return
    }
    // Until the options load, the page cannot know whether a captcha token is needed.
    if (!optionsQuery.isSuccess) {
      if (optionsQuery.isError) {
        setError('network')
        void optionsQuery.refetch()
      }
      return
    }
    if (siteKey && !token) {
      setError('captcha')
      return
    }
    setError(null)
    send(
      v,
      () => {
        setSentTo(v)
        setStep('sent')
        setResendAt(Date.now() + RESEND_SECONDS * 1000)
      },
      (err) => {
        setError(toSignInError(err))
        input.current?.focus()
      },
    )
  }

  const onResend = (): void => {
    if (siteKey && !token) {
      toast(t('signIn.err.captcha.text'), { tone: 'danger' })
      return
    }
    send(
      sentTo,
      () => {
        setResendAt(Date.now() + RESEND_SECONDS * 1000)
        toast(t('sent.resent'), { tone: 'success' })
      },
      (err) => {
        const [title] = ERROR_TEXT[toSignInError(err)]
        toast(t(title), { tone: 'danger' })
      },
    )
  }

  const backToForm = (): void => {
    setStep('enter')
    setError(null)
    request.reset()
  }

  // The captcha stays mounted on every step (resend needs a fresh token too); it shows only when Cloudflare asks.
  const captcha = siteKey ? (
    <Turnstile siteKey={siteKey} onToken={setToken} resetKey={captchaRound} appearance="interaction-only" className="flex justify-center empty:hidden" />
  ) : null

  if (step === 'sent') {
    return (
      <AuthLayout footer={<LegalLinks lang="es" />}>
        <StepMessage tone="accent" role="status" icon={<IconMailCheck />} title={t('sent.title')}>
          <>
            <p className="m-0 text-[15px] leading-normal text-tx2">
              {t('sent.before')}
              <br />
              <span className="font-semibold [overflow-wrap:anywhere] text-tx">{sentTo}</span>.
              <br />
              {t('sent.after')}
            </p>
            <p className="m-0 mt-3 text-[13px] leading-[1.45] text-tx3">
              {t('sent.note1')}
              <br />
              {t('sent.note2')}
            </p>
          </>
        </StepMessage>
        {captcha}
        <div className="flex w-full flex-col gap-2">
          <Button
            variant="outline"
            size="custom"
            className="h-[52px] rounded-[14px] text-[15px]"
            disabled={secondsLeft > 0}
            loading={request.isPending}
            onClick={onResend}
          >
            {secondsLeft > 0 ? t('sent.resendIn', { time: mmss(secondsLeft) }) : t('sent.resend')}
          </Button>
          <Button variant="ghost" size="custom" className="h-12 rounded-[14px] text-[15px]" onClick={backToForm}>
            {t('sent.change')}
          </Button>
        </div>
      </AuthLayout>
    )
  }

  if (step === 'expired') {
    return (
      <AuthLayout footer={<LegalLinks lang="es" />}>
        <StepMessage tone="warn" role="alert" icon={<IconClock />} title={t('expired.title')}>
          <p className="m-0 text-[15px] leading-normal text-tx2">{t('expired.text')}</p>
        </StepMessage>
        <div className="flex w-full flex-col gap-2">
          <Button size="lg" block onClick={backToForm}>
            {t('expired.newLink')}
          </Button>
          {showGoogle && <GoogleButton size="md" />}
        </div>
      </AuthLayout>
    )
  }

  const errorText = error ? ERROR_TEXT[error] : null
  const fieldError = error === 'empty' || error === 'invalid'

  return (
    <AuthLayout
      footer={
        <>
          <a
            href="/login"
            className="mb-4 box-border flex min-h-[60px] items-center gap-3 rounded-[14px] border border-bd bg-sf py-2.5 pr-3 pl-3.5 text-tx no-underline hover:text-tx"
          >
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sf2 text-tx2">
              <IconPhone />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t('signIn.student.title')}</span>
              <span className="mt-px block text-[13px] text-tx3">{t('signIn.student.text')}</span>
            </span>
            <IconChevronRight size={18} className="shrink-0 text-tx3" />
          </a>
          <LegalLinks lang="es" />
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <AppIcon size={76} label="DondeTurno" shadow />
          <div>
            <h1 className="m-0 mb-1.5 text-[26px] leading-[1.2] font-bold">{t('signIn.title')}</h1>
            <p className="m-0 text-[15px] leading-[1.45] text-tx2">{t('signIn.subtitle')}</p>
          </div>
        </div>

        <form noValidate onSubmit={onSubmit} className="m-0 flex flex-col gap-2.5">
          {closed && (
            <Alert tone="warn" role="status" title={t('closed.title')}>
              {t('closed.text')}
            </Alert>
          )}
          {showGoogle && <GoogleButton />}
          {showGoogle && showEmail && (
            <div aria-hidden="true" className="my-1.5 flex items-center gap-3 text-[13px] text-tx3">
              <span className="h-px flex-1 bg-bd" />
              {t('signIn.orEmail')}
              <span className="h-px flex-1 bg-bd" />
            </div>
          )}
          {showEmail && (
            <>
              <label htmlFor="sc-email" className="text-sm font-semibold">
                {t('signIn.emailLabel')}
              </label>
              <input
                ref={input}
                id="sc-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={254}
                placeholder={t('signIn.emailPlaceholder')}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError(null)
                }}
                aria-invalid={fieldError || undefined}
                aria-describedby={errorText ? 'sc-msg' : undefined}
                className="box-border h-[54px] rounded-[14px] border border-bd bg-sf px-3.5 text-[17px] text-tx outline-none focus-visible:border-ac aria-[invalid=true]:border-[1.5px] aria-[invalid=true]:border-dng"
              />
            </>
          )}
          {errorText && (
            <Alert tone="danger" id="sc-msg" title={t(errorText[0])}>
              {t(errorText[1])}
            </Alert>
          )}
          {showEmail && (
            <>
              {captcha}
              <Button type="submit" size="lg" className="mt-1.5" loading={request.isPending}>
                {request.isPending ? t('signIn.submitting') : t('signIn.submit')}
              </Button>
              <p className="m-0 mt-1 text-center text-[13px] leading-[1.45] text-tx3">
                {t('signIn.note.before')}
                <span className="font-semibold text-tx2">{t('signIn.note.free')}</span>.
              </p>
            </>
          )}
        </form>
      </div>
    </AuthLayout>
  )
}
