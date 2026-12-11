import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react'
import { useRequestLink } from '@/api/auth'
import { isApiError } from '@/api/client'
import { apiErrorText } from '@/api/errors'
import { LegalLinks } from '@/app/LegalLinks'
import type { CommonMessages } from '@/i18n/common.es'
import type { StringKeys } from '@/i18n/core'
import { useCommonT } from '@/i18n/common'
import { useDocumentLang, useLocale } from '@/i18n/locale'
import { countryInfo, DEFAULT_COUNTRY, isCountryCode, phoneDigits, type CountryCode } from '@/lib/phone'
import { Alert, AppIcon, AuthLayout, Button, IconMessageCheck, MessageScreen, PhoneInput, PoweredBy, toast } from '@/ui'

const RESEND_SECONDS = 60
const COUNTRY_KEY = 'dt.country'

type LoginError = 'empty' | 'notFound' | 'invalid' | 'country' | 'rateLimited' | 'network' | 'other'

const ERROR_TEXT: Record<LoginError, readonly [StringKeys<CommonMessages>, StringKeys<CommonMessages>]> = {
  empty: ['login.err.empty.title', 'login.err.empty.text'],
  notFound: ['login.err.notFound.title', 'login.err.notFound.text'],
  invalid: ['login.err.invalid.title', 'login.err.invalid.text'],
  country: ['login.err.country.title', 'login.err.country.text'],
  rateLimited: ['login.err.rateLimited.title', 'login.err.rateLimited.text'],
  network: ['login.err.network.title', 'login.err.network.text'],
  other: ['login.err.other.title', 'login.err.other.text'],
}

function toLoginError(err: unknown): LoginError {
  if (!isApiError(err)) return 'other'
  switch (err.code) {
    case 'phone_not_found':
      return 'notFound'
    case 'phone_invalid':
    case 'validation_failed':
      return 'invalid'
    case 'phone_country_not_supported':
      return 'country'
    case 'rate_limited':
      return 'rateLimited'
    case 'network':
      return 'network'
    default:
      return 'other'
  }
}

function readCountry(): CountryCode {
  try {
    const v = localStorage.getItem(COUNTRY_KEY)
    if (isCountryCode(v)) return v
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_COUNTRY
}

function saveCountry(c: CountryCode): void {
  try {
    localStorage.setItem(COUNTRY_KEY, c)
  } catch {
    /* storage unavailable */
  }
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

/** /login — phone + country → SMS link ("Revisá tus SMS"), or an inline error (StudentSignIn artboards). */
export function LoginPage(): ReactElement {
  const locale = useLocale()
  const t = useCommonT()
  useDocumentLang(locale)
  const request = useRequestLink()
  const input = useRef<HTMLInputElement>(null)

  const [country, setCountry] = useState<CountryCode>(readCountry)
  const [phone, setPhone] = useState('')
  const [error, setError] = useState<LoginError | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resendAt, setResendAt] = useState(0)
  const secondsLeft = Math.min(RESEND_SECONDS, useSecondsLeft(resendAt))

  const send = (onDone: () => void, onFail: (err: unknown) => void): void => {
    request.mutate({ country, phone, locale }, { onSuccess: onDone, onError: onFail })
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault()
    if (request.isPending) return
    if (!phoneDigits(phone)) {
      setError('empty')
      input.current?.focus()
      return
    }
    setError(null)
    send(
      () => {
        saveCountry(country)
        setSentTo(`${countryInfo(country).dial} ${phone.trim()}`)
        setResendAt(Date.now() + RESEND_SECONDS * 1000)
      },
      (err) => {
        setError(toLoginError(err))
        input.current?.focus()
      },
    )
  }

  const onResend = (): void => {
    send(
      () => {
        setResendAt(Date.now() + RESEND_SECONDS * 1000)
        toast(t('sent.resent'), { tone: 'success' })
      },
      (err) => toast(apiErrorText(err, locale), { tone: 'danger' }),
    )
  }

  const legalAndBrand = (
    <>
      <LegalLinks lang={locale} />
      <PoweredBy label={t('app.poweredBy')} />
    </>
  )

  if (sentTo) {
    return (
      <MessageScreen
        live
        icon={<IconMessageCheck size={34} />}
        title={t('sent.title')}
        footer={<div className="flex flex-col gap-3">{legalAndBrand}</div>}
        actions={
          <>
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
            <Button
              variant="ghost"
              size="custom"
              className="h-12 rounded-[14px] text-[15px]"
              onClick={() => {
                setSentTo(null)
                request.reset()
              }}
            >
              {t('sent.change')}
            </Button>
          </>
        }
      >
        {t('sent.before')}
        <br />
        <span className="font-semibold text-tx tabular-nums">{sentTo}</span>.
        <br />
        {t('sent.after')}
      </MessageScreen>
    )
  }

  const errorText = error ? ERROR_TEXT[error] : null

  return (
    <AuthLayout
      footer={
        <div className="flex flex-col gap-3">
          <Link
            to="/escuela"
            className="mx-auto flex min-h-11 flex-col items-center justify-center gap-0.5 text-sm leading-[1.35] text-tx2 hover:text-tx"
          >
            {t('login.school.line1')}
            <span className="font-semibold text-ac">{t('login.school.line2')}</span>
          </Link>
          {legalAndBrand}
        </div>
      }
    >
      <div className="flex flex-col gap-7">
        <div className="flex flex-col items-center gap-4 text-center">
          <AppIcon size={76} label="DondeTurno" shadow />
          <div>
            <h1 className="m-0 mb-1.5 text-[26px] leading-[1.2] font-bold">{t('login.title')}</h1>
            <p className="m-0 text-[15px] leading-[1.45] text-tx2">{t('login.subtitle')}</p>
          </div>
        </div>

        <form noValidate onSubmit={onSubmit} className="m-0 flex flex-col gap-2.5">
          <label htmlFor="login-phone" className="text-sm font-semibold">
            {t('login.phoneLabel')}
          </label>
          <PhoneInput
            ref={input}
            id="login-phone"
            country={country}
            onCountryChange={(c) => {
              setCountry(c)
              setError(null)
            }}
            value={phone}
            onValueChange={(v) => {
              setPhone(v)
              setError(null)
            }}
            countryLabel={t('login.country')}
            locale={locale}
            invalid={error !== null}
            describedBy={error ? 'login-msg' : undefined}
          />
          {errorText && (
            <Alert tone="danger" id="login-msg" title={t(errorText[0])}>
              {t(errorText[1])}
            </Alert>
          )}
          <Button type="submit" size="lg" className="mt-1.5" loading={request.isPending}>
            {request.isPending ? t('login.submitting') : t('login.submit')}
          </Button>
        </form>
      </div>
    </AuthLayout>
  )
}
