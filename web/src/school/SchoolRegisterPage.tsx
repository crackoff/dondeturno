// /escuela/nueva — "Creá tu escuela" (SchoolRegister on desktop, SchoolMobileRegister on phones; *Taken when the
// link is used). Signed in with Google or an email link; ends in the new school's "Primeros pasos".
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent, type ReactElement, type ReactNode } from 'react'
import { useAuthOptions, useLogout } from '@/api/auth'
import { isApiError } from '@/api/client'
import { useAuthedMe } from '@/api/me'
import type { SignupCountry } from '@/api/types'
import { LegalLinks } from '@/app/LegalLinks'
import { formatMonthYear } from '@/i18n/format'
import { useDocumentLang } from '@/i18n/locale'
import { schoolT as t } from '@/i18n/school'
import { cx } from '@/lib/cx'
import { Alert, AppIcon, Button, GymTile, IconAlert, IconCheck, IconChevronDown, MessageScreen } from '@/ui'
import { useCreateSchool, useSlugCheck } from './api'
import { SIGNUP_TIMEZONES, siteHost, slugify, slugifyTyping } from './lib'
import { Turnstile } from './Turnstile'

const PREVIEW_COLOR = '#0A6E69'

type FormError = 'name' | 'slugEmpty' | 'slugInvalid' | 'terms' | 'captcha' | 'limit' | 'rateLimited' | 'network' | 'other'

const FORM_ERROR_TEXT = {
  name: 'register.err.name',
  slugEmpty: 'register.err.slugEmpty',
  slugInvalid: 'register.err.slugInvalid',
  terms: 'register.err.terms',
  captcha: 'register.err.captcha',
  limit: 'register.err.limit',
  rateLimited: 'register.err.rateLimited',
  network: 'register.err.network',
  other: 'register.err.other',
} as const satisfies Record<FormError, string>

/** Debounced value (the live slug check waits until typing pauses). */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

function IconInfinity({ size = 18 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 12c-2-2.7-4-4-6-4a4 4 0 0 0 0 8c2 0 4-1.3 6-4zm0 0c2 2.7 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.3-6 4z" />
    </svg>
  )
}

function IconShieldOk({ size = 16 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  )
}

function IconLinkSmall(): ReactElement {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-tx3">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  )
}

const labelClass = 'mb-1.5 block text-sm font-semibold md:text-[13px] md:text-tx2'
const fieldClass =
  'box-border h-12 w-full appearance-none rounded-[14px] border border-bd bg-sf px-3.5 text-base text-tx outline-none focus-visible:border-ac md:h-11 md:rounded-xl md:px-3 md:text-sm'
const hintClass = 'mt-1.5 block text-xs leading-[1.4] text-tx3'

function SelectBox({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="relative">
      {children}
      <IconChevronDown size={16} className="pointer-events-none absolute top-4 right-3.5 text-tx3 md:top-3.5 md:right-3" />
    </div>
  )
}

export function SchoolRegisterPage(): ReactElement {
  useDocumentLang('es')
  const me = useAuthedMe()
  const navigate = useNavigate()
  const logout = useLogout()
  const optionsQuery = useAuthOptions()
  const options = optionsQuery.data
  const create = useCreateSchool()
  const host = siteHost()

  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [touched, setTouched] = useState(false)
  const [country, setCountry] = useState<SignupCountry>('UY')
  const [timezone, setTimezone] = useState(SIGNUP_TIMEZONES.UY[0]?.tz ?? 'America/Montevideo')
  const [terms, setTerms] = useState(false)
  const [token, setToken] = useState('')
  const [captchaRound, setCaptchaRound] = useState(0)
  const [error, setError] = useState<FormError | null>(null)
  const [takenBySubmit, setTakenBySubmit] = useState<{ slug: string; suggestions: string[] } | null>(null)

  const siteKey = options?.turnstile_site_key ?? null
  const checkSlug = useDebounced(slug, 350)
  const checkName = useDebounced(name, 350)
  const check = useSlugCheck(checkSlug, checkName, country)
  const settled = checkSlug === slug && check.data?.slug === slug
  const status: 'empty' | 'checking' | 'available' | 'invalid' | 'taken' = !slug
    ? 'empty'
    : takenBySubmit?.slug === slug
      ? 'taken'
      : settled && check.data
        ? check.data.status
        : 'checking'
  const suggestions = takenBySubmit?.slug === slug ? takenBySubmit.suggestions : (check.data?.suggestions ?? [])

  const onName = (v: string): void => {
    setName(v)
    if (!touched) setSlug(slugify(v))
    if (error === 'name') setError(null)
  }
  const onSlug = (v: string): void => {
    setSlug(slugifyTyping(v))
    setTouched(true)
    if (error === 'slugEmpty' || error === 'slugInvalid') setError(null)
  }
  const pick = (s: string): void => {
    setSlug(s)
    setTouched(true)
    setError(null)
  }
  const onCountry = (c: SignupCountry): void => {
    setCountry(c)
    setTimezone(SIGNUP_TIMEZONES[c][0]?.tz ?? '')
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault()
    if (create.isPending) return
    // A link still being typed ("club-") is finished here; the server checks it again.
    const finalSlug = slugify(slug)
    if (finalSlug !== slug) setSlug(finalSlug)
    let err: FormError | null = null
    if (!name.trim()) err = 'name'
    else if (!finalSlug) err = 'slugEmpty'
    else if (finalSlug === slug && status === 'invalid') err = 'slugInvalid'
    else if (!terms) err = 'terms'
    else if (optionsQuery.isError) err = 'network'
    else if (siteKey && !token) err = 'captcha'
    setError(err)
    if (optionsQuery.isError) void optionsQuery.refetch()
    // Until the options load, the page cannot know whether a captcha token is needed.
    if (err || !optionsQuery.isSuccess || (finalSlug === slug && status === 'taken')) return
    create.mutate(
      { name: name.trim(), slug: finalSlug, country, timezone, accept_terms: true, ...(siteKey ? { turnstile_token: token } : {}) },
      {
        onSuccess: () => {
          void navigate({ to: '/admin/$slug/inicio', params: { slug: finalSlug }, replace: true })
        },
        onError: (err) => {
          if (siteKey) setCaptchaRound((n) => n + 1)
          if (!isApiError(err)) return setError('other')
          switch (err.code) {
            case 'slug_taken': {
              const raw = err.details?.suggestions
              const sg = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
              setTakenBySubmit({ slug: finalSlug, suggestions: sg })
              return
            }
            case 'slug_invalid':
              return setError('slugInvalid')
            case 'terms_required':
              return setError('terms')
            case 'captcha_failed':
              return setError('captcha')
            case 'school_limit':
              return setError('limit')
            case 'rate_limited':
              return setError('rateLimited')
            case 'network':
              return setError('network')
            case 'email_not_verified':
              void navigate({ to: '/escuela', replace: true })
              return
            default:
              return setError('other')
          }
        },
      },
    )
  }

  const link = `${host}/g/${slug}`
  const slugBad = status === 'taken' || status === 'invalid'

  const slugMessage =
    status === 'available' ? (
      <span id="sr-slug-msg" className={hintClass}>
        <span className="font-semibold text-ac md:hidden">{t('register.availableMobile')} </span>
        <span className="md:hidden">
          {t('register.slugOkMobile')} {link}
        </span>
        <span className="hidden md:inline">
          {t('register.slugOk')} <span className="font-semibold text-tx2">{link}</span>
        </span>
      </span>
    ) : slugBad ? (
      <div id="sr-slug-msg" role="alert" className="mt-2 flex items-start gap-2 rounded-xl bg-dbg px-3 py-2.5 text-[13px] leading-[1.4] text-dng">
        <IconAlert size={18} className="mt-px shrink-0" />
        <div className="min-w-0 flex-1">
          {status === 'taken' ? (
            <>
              <span className="block text-sm font-semibold">{t('register.taken.title')}</span>
              <span className="block md:hidden">{t('register.taken.textMobile')}</span>
              <span className="hidden md:block">{t('register.taken.text', { link })}</span>
            </>
          ) : (
            <span className="block">{t('register.err.slugInvalid')}</span>
          )}
          {suggestions.length > 0 && (
            <span className="mt-2 flex flex-wrap gap-1.5">
              {suggestions.map((s, i) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => pick(s)}
                  className={cx(
                    'h-9 rounded-[18px] border border-bd bg-sf px-3 text-[13px] font-semibold text-tx md:h-8 md:rounded-2xl',
                    i > 1 && 'max-md:hidden',
                  )}
                >
                  {s}
                </button>
              ))}
            </span>
          )}
        </div>
      </div>
    ) : (
      <span id="sr-slug-msg" className={hintClass}>
        {t('register.slugHint')}
      </span>
    )

  // Registration is off on servers without Turnstile (the endpoints answer 503 there).
  if (options && !options.school_signup) {
    return (
      <MessageScreen
        tone="warn"
        icon={<IconAlert size={34} strokeWidth={1.8} />}
        title={t('closed.title')}
        footer={<LegalLinks lang="es" />}
        actions={
          <Button variant="outline" size="lg" block disabled={logout.isPending} onClick={() => logout.mutate()}>
            {t('register.logout')}
          </Button>
        }
      >
        {t('closed.text')}
      </MessageScreen>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-tx">
      {/* Phones: SchoolMobileRegister header. */}
      <header className="flex items-center gap-2 px-5 pt-[max(16px,env(safe-area-inset-top))] pb-2 md:hidden">
        <AppIcon size={32} />
        <span className="flex-1 font-display text-[15px] font-bold">DondeTurno</span>
        <span className="text-[13px] font-medium text-tx3">{t('register.step')}</span>
      </header>
      {/* Desktop: SchoolRegister header. */}
      <header className="hidden items-center gap-2.5 border-b border-bd bg-sf px-8 py-3.5 md:flex">
        <AppIcon size={36} />
        <span className="flex-1 font-display text-[15px] font-bold">DondeTurno</span>
        <span className="text-[13px] text-tx3">{me.user.email}</span>
        <Button variant="outline" size="sm" className="text-tx2" disabled={logout.isPending} onClick={() => logout.mutate()}>
          {t('register.logout')}
        </Button>
      </header>

      <main className="mx-auto box-border flex w-full max-w-[1104px] flex-1 flex-wrap items-start gap-8 px-5 pt-2.5 pb-6 md:px-8 md:pt-9 md:pb-12">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-3.5 md:gap-5">
          <div>
            <div className="mb-1.5 hidden text-[13px] font-semibold text-tx3 md:block">{t('register.step')}</div>
            <h1 className="m-0 text-[26px] leading-[1.15] font-bold md:text-[30px]">{t('register.title')}</h1>
            <p className="m-0 mt-1 text-sm leading-[1.45] text-tx2 md:hidden">{t('register.subtitleMobile')}</p>
            <p className="m-0 mt-1.5 hidden max-w-[560px] text-sm leading-normal text-tx2 md:block">{t('register.subtitle')}</p>
          </div>

          <form
            noValidate
            aria-label={t('register.formLabel')}
            onSubmit={onSubmit}
            className="m-0 flex flex-col gap-3.5 md:gap-[18px] md:rounded-2xl md:border md:border-bd md:bg-sf md:px-6 md:pt-[22px] md:pb-6"
          >
            <div>
              <label className={labelClass} htmlFor="sr-name">
                {t('register.name')}
              </label>
              <input
                id="sr-name"
                className={fieldClass}
                type="text"
                maxLength={120}
                autoComplete="organization"
                placeholder={t('register.namePlaceholder')}
                value={name}
                aria-invalid={error === 'name' || undefined}
                onChange={(e) => onName(e.target.value)}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="sr-slug">
                {t('register.slug')}
              </label>
              <div
                className={cx(
                  'box-border flex h-12 items-center overflow-hidden rounded-[14px] bg-sf focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ac md:h-11 md:rounded-xl',
                  slugBad || error === 'slugEmpty' ? 'border-[1.5px] border-dng' : 'border border-bd',
                )}
              >
                <span className="pr-px pl-3.5 text-[15px] whitespace-nowrap text-tx3 md:pr-0.5 md:pl-3 md:text-sm">{host}/g/</span>
                <input
                  id="sr-slug"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={60}
                  placeholder={t('register.slugPlaceholder')}
                  value={slug}
                  aria-invalid={slugBad || error === 'slugEmpty' ? true : undefined}
                  aria-describedby="sr-slug-msg"
                  onChange={(e) => onSlug(e.target.value)}
                  onBlur={() => setSlug((s) => slugify(s))}
                  className="h-full min-w-0 flex-1 border-0 bg-transparent pr-1.5 text-base font-semibold text-tx outline-none md:pr-2 md:text-sm"
                />
                {status === 'available' && (
                  <span className="flex items-center gap-[5px] pr-3 text-xs font-semibold whitespace-nowrap text-ac">
                    <IconCheck size={18} strokeWidth={2.4} className="md:size-4" />
                    <span className="sr-only md:not-sr-only">{t('register.available')}</span>
                  </span>
                )}
              </div>
              {slugMessage}
            </div>

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 md:gap-4">
              <div>
                <label className={labelClass} htmlFor="sr-country">
                  {t('register.country')}
                </label>
                <SelectBox>
                  <select id="sr-country" className={fieldClass} value={country} onChange={(e) => onCountry(e.target.value === 'AR' ? 'AR' : 'UY')}>
                    <option value="UY">{t('register.country.UY')}</option>
                    <option value="AR">{t('register.country.AR')}</option>
                  </select>
                </SelectBox>
                <span className={hintClass}>{t('register.countryHint')}</span>
              </div>
              <div>
                <label className={labelClass} htmlFor="sr-tz">
                  {t('register.timezone')}
                </label>
                <SelectBox>
                  <select id="sr-tz" className={fieldClass} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                    {SIGNUP_TIMEZONES[country].map((z) => (
                      <option key={z.tz} value={z.tz}>
                        {z.label}
                      </option>
                    ))}
                  </select>
                </SelectBox>
                <span className={cx(hintClass, 'max-md:hidden')}>{t('register.timezoneHint')}</span>
              </div>
            </div>

            <div className="hidden h-px bg-bd md:block" />

            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 text-sm leading-[1.45] md:min-h-0">
              <input
                type="checkbox"
                checked={terms}
                onChange={(e) => {
                  setTerms(e.target.checked)
                  if (error === 'terms') setError(null)
                }}
                aria-invalid={error === 'terms' || undefined}
                className="m-0 mt-px size-[18px] shrink-0 accent-ac"
              />
              <span>
                {t('register.terms.before')}
                <a href="/terminos" target="_blank" rel="noopener" className="font-semibold">
                  {t('register.terms.terms')}
                </a>
                {t('register.terms.and')}
                <a href="/privacidad" target="_blank" rel="noopener" className="font-semibold">
                  {t('register.terms.privacy')}
                </a>
                <span className="max-md:hidden">{t('register.terms.after')}</span>
                <span className="md:hidden">.</span>
              </span>
            </label>

            {siteKey && <Turnstile siteKey={siteKey} onToken={setToken} resetKey={captchaRound} className="min-h-[65px]" />}

            {error && (
              <Alert tone="danger" id="sr-msg">
                {t(FORM_ERROR_TEXT[error])}
              </Alert>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <Button type="submit" size="custom" loading={create.isPending} className="h-[54px] w-full rounded-[14px] text-base md:h-12 md:w-auto md:rounded-xl md:px-[22px] md:text-[15px]">
                {create.isPending ? t('register.submitting') : t('register.submit')}
              </Button>
              <span className="hidden items-center gap-1.5 text-[13px] font-medium text-tx2 md:flex">
                <span className="text-ac">
                  <IconShieldOk />
                </span>
                {t('register.free')}
              </span>
            </div>

            {/* Phones: the "Gratis para siempre" box under the button. */}
            <div className="flex items-start gap-2.5 rounded-[14px] bg-acs px-3.5 py-3 md:hidden">
              <span className="mt-px shrink-0 text-ac">
                <IconInfinity size={20} />
              </span>
              <div className="text-[13px] leading-[1.45] text-tx2">
                <div className="mb-0.5 text-sm font-semibold text-tx">{t('register.freeBox.title')}</div>
                {t('register.freeMobile.text')}
              </div>
            </div>
          </form>
        </div>

        {/* Desktop: preview and "Gratis para siempre". */}
        <aside className="hidden min-w-0 flex-[1_1_340px] flex-col gap-5 pt-1 md:flex">
          <section aria-label={t('register.preview.label')} className="rounded-2xl border border-bd bg-sf px-5 pt-[18px] pb-5">
            <div className="lbl">{t('register.preview.label')}</div>
            <div className="rounded-[14px] bg-sf2 p-3.5">
              <div className="glass flex items-center gap-2.5 rounded-[20px] py-2 pr-3 pl-2.5">
                <GymTile name={name.trim() || t('register.preview.name')} color={PREVIEW_COLOR} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[17px] leading-[1.2] font-bold">{name.trim() || t('register.preview.name')}</span>
                  <span className="mt-px block text-xs text-tx2">{formatMonthYear(new Date(), timezone, 'es')}</span>
                </span>
              </div>
              <div className="mt-2.5 flex min-w-0 items-center gap-2 px-1 text-[13px] text-tx2">
                <IconLinkSmall />
                <span className="truncate">
                  {host}/g/<span className="font-semibold text-tx">{slug || t('register.slugPlaceholder')}</span>
                </span>
              </div>
            </div>
            <p className="m-0 mt-3 text-xs leading-[1.45] text-tx3">{t('register.preview.note')}</p>
          </section>

          <section aria-label={t('register.freeBox.title')} className="rounded-2xl bg-acs px-5 pt-[18px] pb-5">
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-ac text-acfg">
                <IconInfinity />
              </span>
              <h2 className="m-0 text-lg font-semibold">{t('register.freeBox.title')}</h2>
            </div>
            <p className="m-0 mt-3 text-sm leading-normal text-tx">{t('register.freeBox.text')}</p>
            <div className="my-3.5 h-px bg-ac/20" />
            <p className="m-0 text-[13px] leading-normal text-tx2">
              <span className="font-semibold text-tx">{t('register.freeBox.paidLead')}</span>
              {t('register.freeBox.paid')}
            </p>
          </section>
        </aside>
      </main>
    </div>
  )
}
