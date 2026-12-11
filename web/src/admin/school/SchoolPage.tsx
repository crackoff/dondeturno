// Escuela (AdminSchool*, AdminMobileSchool*): the school's data and the optional paid logo. Admin only.
// The logo is a yearly Paddle subscription. The page opens Paddle's checkout, but only Paddle's webhook
// turns the logo on, so after a payment the page polls until the server reports it as active.
import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from 'react'
import { meKey } from '@/api/me'
import { useBillingConfig } from '@/billing/api'
import { eventCustomData, eventName, onPaddleEvent, openLogoCheckout } from '@/billing/paddle'
import { adminT as t } from '@/i18n/admin'
import { formatDate } from '@/i18n/format'
import { cx } from '@/lib/cx'
import { COUNTRIES, isCountryCode, type CountryCode } from '@/lib/phone'
import { defaultTimezone, isValidSlug, timezoneLabel, timezoneOptions } from '@/platform/lib/gym'
import { PhotoDecodeError } from '@/student/photo'
import {
  Alert,
  Button,
  FieldHint,
  GymTile,
  IconArrowRight,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconExternal,
  IconImage,
  Input,
  Label,
  Select,
  Spinner,
  StatusPill,
  toast,
} from '@/ui'
import { ColorSwatches } from '@/ui/ColorSwatches'
import { AdminPageHeader } from '../AdminLayout'
import {
  SCHOOL_SAVED_KEY,
  useCancelLogo,
  useDeleteLogo,
  useLogoPortal,
  useSchool,
  useUpdateSchool,
  useUploadLogo,
  type School,
  type SchoolUpdate,
} from '../api'
import { colorLabel, FieldError, FormDialog, LoadState, useAdmin } from '../common'
import { useConfirmFlow, type ConfirmFlow } from '../confirm'
import { useAdminErrorText } from '../lib/errors'
import { useIsDesktop } from '../lib/useMediaQuery'

/** After a payment: poll every 3 s for 2 minutes, then every 15 s. */
type Confirming = 'no' | 'waiting' | 'slow'
const POLL_MS = 3000
const SLOW_POLL_MS = 15000
const SLOW_AFTER_MS = 120000

export function SchoolPage(): ReactElement {
  const { membership, slug } = useAdmin()
  const desktop = useIsDesktop()
  const [confirming, setConfirming] = useState<Confirming>('no')
  const school = useSchool(slug, confirming === 'waiting' ? POLL_MS : confirming === 'slow' ? SLOW_POLL_MS : false)
  const [editOpen, setEditOpen] = useState(false)
  const confirm = useConfirmFlow()
  const qc = useQueryClient()
  const state = school.data?.logo.state

  useEffect(() => {
    // Saved with a new link: the page was reloaded on the new address, so confirm here.
    try {
      if (sessionStorage.getItem(SCHOOL_SAVED_KEY) === null) return
      sessionStorage.removeItem(SCHOOL_SAVED_KEY)
    } catch {
      return
    }
    toast(t('saved'), { tone: 'success' })
  }, [])

  // Only a checkout for this school counts (a checkout opened for another school can finish after switching).
  const gymId = school.data?.checkout?.custom_data.gym_id
  const gymIdRef = useRef(gymId)
  useEffect(() => {
    gymIdRef.current = gymId
  }, [gymId])
  useEffect(() => setConfirming('no'), [slug])
  useEffect(
    () =>
      onPaddleEvent((event) => {
        if (eventName(event) !== 'checkout.completed') return
        const paidGym = eventCustomData(event)?.gym_id
        if (paidGym === undefined || paidGym === gymIdRef.current) setConfirming('waiting')
      }),
    [],
  )
  useEffect(() => {
    if (confirming !== 'waiting') return
    const timer = setTimeout(() => setConfirming((c) => (c === 'waiting' ? 'slow' : c)), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [confirming])
  useEffect(() => {
    if (state !== 'active' || confirming === 'no') return
    setConfirming('no')
    // The sidebar and the gym menus read the logo from `/me`.
    void qc.invalidateQueries({ queryKey: meKey })
  }, [state, confirming, qc])

  const header = (
    <div className="flex items-center gap-1">
      {!desktop && (
        <Link
          to="/admin/$slug/horarios"
          params={{ slug }}
          aria-label={t('back')}
          className="-ml-3 flex size-11 shrink-0 items-center justify-center rounded-[14px] text-tx2"
        >
          <IconChevronLeft size={22} />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <AdminPageHeader membership={membership} title={t('school.title')} description={t('school.intro')} />
      </div>
    </div>
  )

  if (!school.data) {
    return (
      <>
        {header}
        <section className="rounded-2xl border border-bd bg-sf">
          <LoadState error={school.error} onRetry={() => void school.refetch()} />
        </section>
      </>
    )
  }

  const data = school.data
  const logo = (
    <LogoCard
      school={data}
      refresh={async () => (await school.refetch({ throwOnError: true })).data}
      slug={slug}
      tz={membership.gym.timezone}
      mobile={!desktop}
      confirming={confirming}
      confirm={confirm}
    />
  )

  if (desktop) {
    return (
      <>
        {header}
        <div className="flex flex-wrap items-start gap-5">
          <section
            aria-label={t('school.dataAria')}
            className="flex min-w-0 flex-[999_1_480px] flex-col gap-4 rounded-2xl border border-bd bg-sf px-5 pt-[18px] pb-5"
          >
            <h2 className="m-0 text-lg font-semibold">{t('school.data')}</h2>
            <SchoolForm key={data.gym.slug} school={data} slug={slug} formId="school-form" inlineSubmit />
          </section>
          {logo}
        </div>
        {confirm.dialog}
      </>
    )
  }

  const gym = data.gym
  return (
    <>
      {header}
      <button
        type="button"
        aria-label={t('school.editAria')}
        onClick={() => setEditOpen(true)}
        className="flex w-full items-center gap-3 rounded-2xl border border-bd bg-sf py-3 pr-2.5 pl-3.5 text-left text-tx"
      >
        <GymTile name={gym.name} color={gym.color} logoUrl={gym.logo_url} size={44} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{gym.name}</span>
          <span className="mt-0.5 block truncate text-[13px] text-tx3">
            {t('school.slugPrefix')}
            {gym.slug}
          </span>
        </span>
        <span className="text-sm font-semibold text-ac">{t('edit')}</span>
        <IconChevronRight size={18} className="shrink-0 text-tx3" />
      </button>
      {logo}
      <p className="m-0 mx-1 text-[13px] leading-[1.45] text-tx3">{t('school.footer')}</p>
      {editOpen && <SchoolEditDialog school={data} slug={slug} onClose={() => setEditOpen(false)} />}
      {confirm.dialog}
    </>
  )
}

// ───────── Datos ─────────

interface SchoolFormProps {
  school: School
  slug: string
  formId: string
  /** Desktop card: "Guardar cambios" under the fields. The phone sheet puts it in its footer. */
  inlineSubmit?: boolean
  onSaved?: () => void
  onPendingChange?: (pending: boolean) => void
}

function SchoolForm({ school, slug, formId, inlineSubmit, onSaved, onPendingChange }: SchoolFormProps): ReactElement {
  const gym = school.gym
  const initialCountry: CountryCode = isCountryCode(gym.country) ? gym.country : 'UY'
  const [name, setName] = useState(gym.name)
  const [slugValue, setSlugValue] = useState(gym.slug)
  const [color, setColor] = useState(gym.color.toUpperCase())
  const [country, setCountry] = useState<CountryCode>(initialCountry)
  const [timezone, setTimezone] = useState(gym.timezone)
  // What the form started from (or last saved): only fields changed from it are sent, so a change another admin
  // made meanwhile is not overwritten with this form's older value.
  const [base, setBase] = useState(() => ({ name: gym.name, slug: gym.slug, color: gym.color.toUpperCase(), country: initialCountry, timezone: gym.timezone }))
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const update = useUpdateSchool(slug)
  const errorText = useAdminErrorText()

  useEffect(() => {
    onPendingChange?.(update.isPending)
  }, [update.isPending, onPendingChange])

  const nameErr = touched && !name.trim()
  const slugErr = touched && !isValidSlug(slugValue)
  // Schools sign up in Uruguay or Argentina; an older school elsewhere keeps its country.
  const countries = COUNTRIES.filter((c) => c.code !== 'BR' || c.code === gym.country)

  const copyLink = (): void => {
    const url = `${window.location.origin}/g/${gym.slug}`
    if (!navigator.clipboard) {
      toast(url)
      return
    }
    navigator.clipboard.writeText(url).then(
      () => toast(t('school.copied'), { tone: 'success' }),
      () => toast(url),
    )
  }

  const submit = (e: FormEvent): void => {
    e.preventDefault()
    setTouched(true)
    setError(null)
    if (!name.trim() || !isValidSlug(slugValue)) return
    const values = { name: name.trim(), slug: slugValue, color, country, timezone }
    const body: SchoolUpdate = {
      ...(values.name !== base.name ? { name: values.name } : {}),
      ...(values.slug !== base.slug ? { slug: values.slug } : {}),
      ...(values.country !== base.country ? { country: values.country } : {}),
      ...(values.timezone !== base.timezone ? { timezone: values.timezone } : {}),
      ...(values.color !== base.color ? { color: values.color } : {}),
    }
    if (Object.keys(body).length === 0) {
      onSaved?.()
      return
    }
    update.mutate(body, {
      onSuccess: (s) => {
        if (s.gym.slug !== gym.slug) return // the page reloads on the new address and confirms there
        setBase(values)
        toast(t('saved'), { tone: 'success' })
        onSaved?.()
      },
      onError: (err) => setError(errorText(err)),
    })
  }

  return (
    <form id={formId} className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <div>
        <Label htmlFor={`${formId}-name`}>{t('school.name')}</Label>
        <Input
          id={`${formId}-name`}
          value={name}
          maxLength={120}
          invalid={nameErr}
          aria-describedby={nameErr ? `${formId}-name-err` : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        <FieldError id={`${formId}-name-err`}>{nameErr && t('school.err.name')}</FieldError>
      </div>
      <div>
        <Label htmlFor={`${formId}-slug`}>{t('school.slug')}</Label>
        <div
          className={cx(
            'box-border flex h-11 items-center overflow-hidden rounded-xl bg-sf',
            slugErr ? 'border-[1.5px] border-dng' : 'border border-bd focus-within:border-ac',
          )}
        >
          <span className="pr-0.5 pl-3 text-sm whitespace-nowrap text-tx3">{t('school.slugPrefix')}</span>
          <input
            id={`${formId}-slug`}
            value={slugValue}
            maxLength={50}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={slugErr || undefined}
            aria-describedby={`${formId}-slug-hint`}
            onChange={(e) => setSlugValue(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
            className="h-full min-w-0 flex-1 border-0 bg-transparent pr-2 text-sm font-semibold text-tx outline-none focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={copyLink}
            className="mr-1 h-9 shrink-0 rounded-[9px] border-0 bg-transparent px-3 text-[13px] font-semibold text-ac"
          >
            {t('school.copy')}
          </button>
        </div>
        {slugErr ? (
          <FieldError id={`${formId}-slug-hint`}>{t('school.err.slug')}</FieldError>
        ) : (
          <FieldHint id={`${formId}-slug-hint`}>{t('school.slugHint')}</FieldHint>
        )}
      </div>
      <div>
        <ColorSwatches value={color} onChange={setColor} legend={t('school.color')} labelOf={colorLabel} customLabel={t('color.custom')} />
        <FieldHint>{t('school.colorHint')}</FieldHint>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <Label htmlFor={`${formId}-country`}>{t('school.country')}</Label>
          <Select
            id={`${formId}-country`}
            value={country}
            onChange={(e) => {
              if (!isCountryCode(e.target.value)) return
              setCountry(e.target.value)
              setTimezone(defaultTimezone(e.target.value))
            }}
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name.es}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor={`${formId}-tz`}>{t('school.timezone')}</Label>
          <Select id={`${formId}-tz`} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
            {timezoneOptions(country, timezone).map((tz) => (
              <option key={tz} value={tz}>
                {timezoneLabel(tz)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {inlineSubmit && (
        <div className="flex justify-end pt-0.5">
          <Button type="submit" loading={update.isPending}>
            {t('saveChanges')}
          </Button>
        </div>
      )}
    </form>
  )
}

function SchoolEditDialog({ school, slug, onClose }: { school: School; slug: string; onClose: () => void }): ReactElement {
  const [pending, setPending] = useState(false)
  return (
    <FormDialog
      // While saving, the sheet stays open: an error (link taken…) must reach the form.
      onClose={() => {
        if (!pending) onClose()
      }}
      title={t('school.data')}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="school-sheet" className="flex-1" loading={pending}>
            {t('saveChanges')}
          </Button>
        </>
      }
    >
      <SchoolForm school={school} slug={slug} formId="school-sheet" onSaved={onClose} onPendingChange={setPending} />
    </FormDialog>
  )
}

// ───────── Logo ─────────

interface LogoCardProps {
  school: School
  /** Reloads the school (fresh checkout data) and returns it. */
  refresh: () => Promise<School | undefined>
  slug: string
  tz: string
  mobile: boolean
  confirming: Confirming
  confirm: ConfirmFlow
}

function LogoCard({ school, refresh, slug, tz, mobile, confirming, confirm }: LogoCardProps): ReactElement {
  const { logo, gym } = school
  const config = useBillingConfig()
  const qc = useQueryClient()
  const [opening, setOpening] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const upload = useUploadLogo(slug)
  const remove = useDeleteLogo(slug)
  const cancel = useCancelLogo(slug)
  const portal = useLogoPortal(slug)
  const errorText = useAdminErrorText()
  const logoError = (err: unknown): string => (err instanceof PhotoDecodeError ? t('error.logo_invalid') : errorText(err))
  const date = (iso: string | null): string => (iso ? formatDate(iso, tz, 'es') : t('dash'))

  const billing = config.data
  const canPay = !!billing && billing.enabled && !!billing.price_id && !!school.checkout

  // The school this card shows now, and whether a checkout it opened is on screen (for checkout.error).
  const slugRef = useRef(slug)
  const ownCheckout = useRef(false)
  useEffect(() => {
    slugRef.current = slug
    return () => {
      slugRef.current = ''
    }
  }, [slug])
  useEffect(
    () =>
      onPaddleEvent((event) => {
        const name = eventName(event)
        if (name === 'checkout.error' && ownCheckout.current) {
          ownCheckout.current = false
          toast(t('logo.payUnavailable'), { tone: 'danger' })
        } else if (name === 'checkout.closed' || name === 'checkout.completed') {
          ownCheckout.current = false
        }
      }),
    [],
  )

  const pay = async (): Promise<void> => {
    const started = slug
    setOpening(true)
    try {
      // Fresh settings and checkout data first: another admin may have paid already, and the checkout data is
      // signed with the server's current secret.
      // throwOnError: a failed reload must not fall back to the cached (possibly stale) data.
      const [cfg, fresh] = await Promise.all([config.refetch({ throwOnError: true }), refresh()])
      if (slugRef.current !== started) return
      const settings = cfg.data
      if (fresh?.logo.state === 'active') {
        // Paid meanwhile (another admin): the card now shows it; the sidebar reads the logo from `/me`.
        void qc.invalidateQueries({ queryKey: meKey })
        return
      }
      if (!settings?.enabled || !fresh?.checkout) {
        toast(t('logo.payUnavailable'), { tone: 'danger' })
        return
      }
      ownCheckout.current = true
      const opened = await openLogoCheckout(settings, { customData: fresh.checkout.custom_data, email: fresh.checkout.email }, () => slugRef.current === started)
      if (!opened) ownCheckout.current = false
    } catch {
      ownCheckout.current = false
      toast(t('logo.payUnavailable'), { tone: 'danger' })
    } finally {
      setOpening(false)
    }
  }

  const pickFile = (): void => fileRef.current?.click()
  const onFile = (file: File | undefined): void => {
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    upload.mutate(file, {
      onSuccess: () => toast(t('logo.uploaded'), { tone: 'success' }),
      onError: (err) => toast(logoError(err), { tone: 'danger' }),
    })
  }

  const askRemove = (): void =>
    confirm.ask({
      title: t('logo.removeTitle'),
      message: t('logo.removeText'),
      confirmLabel: t('logo.removeConfirm'),
      action: () => remove.mutateAsync(),
      onDone: () => toast(t('logo.removed')),
    })

  const askCancel = (): void =>
    confirm.ask({
      title: t('logo.cancelTitle'),
      message: t('logo.cancelText', { date: date(logo.paid_until) }),
      confirmLabel: t('logo.cancel'),
      cancelLabel: t('logo.cancelKeep'),
      action: () => cancel.mutateAsync(),
      onDone: () => toast(t('logo.canceled')),
    })

  const manage = async (): Promise<void> => {
    // Opened before the request so popup blockers allow it; the portal link is set when it arrives. Awaited here
    // (not in mutate callbacks) so the tab is settled even if the admin has left this page meanwhile.
    const win = window.open('', '_blank')
    let url: string
    try {
      url = await portal.mutateAsync()
    } catch (err) {
      win?.close()
      toast(errorText(err), { tone: 'danger' })
      return
    }
    if (win) {
      win.opener = null
      win.location.href = url
    } else {
      window.location.assign(url)
    }
  }

  const pill =
    logo.state === 'active' ? (
      <StatusPill tone="ok">{t('logo.pill.active')}</StatusPill>
    ) : logo.state === 'lapsed' ? (
      <StatusPill tone="warn">{t('logo.pill.lapsed')}</StatusPill>
    ) : (
      <span className="rounded-[10px] bg-sf2 px-2.5 py-[3px] text-xs font-semibold whitespace-nowrap text-tx2">{t('logo.pill.locked')}</span>
    )

  const tile = mobile ? 48 : 56
  const initials = <GymTile name={gym.name} color={gym.color} size={tile} className={mobile ? undefined : 'mx-auto'} />
  const arrow = <IconArrowRight size={mobile ? 18 : 20} className="shrink-0 text-tx3" />
  const payButton = (label: string): ReactElement => (
    <Button
      size="custom"
      block
      className={cx('text-[15px]', mobile ? 'h-[52px] rounded-[14px]' : 'h-12 rounded-xl')}
      disabled={!canPay || confirming !== 'no'}
      loading={opening}
      onClick={() => void pay()}
    >
      {label}
      {!opening && <IconExternal size={16} />}
    </Button>
  )
  const payStatus =
    confirming !== 'no' ? (
      <p role="status" className="m-0 -mt-1.5 flex items-start gap-2 text-xs leading-[1.45] text-tx2">
        {confirming === 'waiting' && <Spinner size={14} className="mt-px shrink-0 text-ac" />}
        {confirming === 'waiting' ? t('logo.confirming') : t('logo.confirmSlow')}
      </p>
    ) : config.isError ? (
      <p role="alert" className="m-0 -mt-1.5 flex flex-wrap items-center gap-x-2 text-xs leading-[1.45] text-dng">
        {t('logo.configError')}
        <button type="button" onClick={() => void config.refetch()} className="border-0 bg-transparent p-0 text-xs font-semibold text-ac">
          {t('retry')}
        </button>
      </p>
    ) : !canPay && billing ? (
      <p className="m-0 -mt-1.5 text-xs leading-[1.45] text-tx3">{t('logo.payUnavailable')}</p>
    ) : null

  let body: ReactNode
  if (logo.state === 'active') {
    const until = date(logo.paid_until)
    const imageSize = mobile ? 64 : 72
    body = (
      <>
        <div className={cx('flex items-center rounded-[14px] bg-sf2', mobile ? 'gap-3.5 p-3' : 'gap-4 p-3.5')}>
          {logo.image_url ? (
            <img
              src={logo.image_url}
              alt={t('logo.alt', { name: gym.name })}
              className="shrink-0 object-cover"
              style={{ width: imageSize, height: imageSize, borderRadius: Math.round(imageSize * 0.3) }}
            />
          ) : (
            <Placeholder size={imageSize} />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold">{logo.image_url ? t('logo.visible') : t('logo.missing')}</div>
            {(!mobile || !logo.image_url) && (
              <div className="mt-0.5 text-[13px] leading-[1.4] text-tx2">
                {logo.image_url ? t('logo.visibleText') : t('logo.missingText')}
              </div>
            )}
            <div className={cx('flex flex-wrap gap-2', mobile ? 'mt-2' : 'mt-2.5')}>
              <Button
                variant={logo.image_url ? 'secondary' : 'primary'}
                size="custom"
                className={cx('rounded-[10px] px-3 text-[13px]', mobile ? 'h-10' : 'h-9')}
                loading={upload.isPending}
                onClick={pickFile}
              >
                {logo.image_url ? t('logo.change') : t('logo.upload')}
              </Button>
              {logo.image_url && (
                <Button
                  variant="ghost"
                  size="custom"
                  className={cx('rounded-[10px] px-2.5 text-[13px] text-tx2', mobile ? 'h-10' : 'h-9')}
                  disabled={upload.isPending}
                  onClick={askRemove}
                >
                  {t('logo.remove')}
                </Button>
              )}
            </div>
          </div>
        </div>
        {(!mobile || !logo.image_url) && <p className="m-0 -mt-1.5 text-xs leading-[1.45] text-tx3">{t('logo.imageHint')}</p>}
        <div className="overflow-hidden rounded-xl border border-bd text-sm">
          <div className="flex min-h-11 items-center gap-3 px-3">
            <span className="flex-1 text-tx2">{t('logo.paidUntil')}</span>
            <span className="font-semibold tabular-nums">{until}</span>
          </div>
          <div className="flex min-h-11 items-center gap-3 border-t border-bd px-3">
            <span className="flex-1 text-tx2">{t('logo.renewal')}</span>
            <span className={cx('font-semibold', logo.past_due && 'text-wtx')}>
              {logo.cancel_at_period_end
                ? t('logo.renewalCanceled')
                : logo.past_due
                  ? t('logo.renewalPastDue')
                  : t('logo.renewalAuto')}
            </span>
          </div>
        </div>
        <div className={cx('flex', mobile ? 'flex-col' : 'flex-wrap gap-2.5')}>
          <Button
            variant="secondary"
            size="custom"
            className={cx('text-sm', mobile ? 'h-12 rounded-[14px] text-[15px]' : 'h-11 flex-[1_1_180px] rounded-xl px-3.5')}
            loading={portal.isPending}
            onClick={() => void manage()}
          >
            {t('logo.manage')}
            {!portal.isPending && <IconExternal size={16} />}
          </Button>
          {!logo.cancel_at_period_end && (
            <Button
              variant={mobile ? 'danger-ghost' : 'danger'}
              size="custom"
              className={cx('text-sm', mobile ? 'mt-1 h-11 rounded-[14px]' : 'h-11 rounded-xl px-3.5')}
              onClick={askCancel}
            >
              {t('logo.cancel')}
            </Button>
          )}
        </div>
        <Facts>
          <Fact>
            {logo.cancel_at_period_end
              ? t('logo.visibleUntil', { date: until })
              : logo.past_due
                ? t('logo.pastDue')
                : t('logo.ifCancel', { date: until })}
          </Fact>
          <Fact>{t('logo.fact.terms')}</Fact>
        </Facts>
      </>
    )
  } else if (logo.state === 'lapsed') {
    const hidden = logo.image_url ? (
      <img
        src={logo.image_url}
        alt={t('logo.hiddenAlt')}
        className={cx('shrink-0 object-cover opacity-40 grayscale', !mobile && 'mx-auto')}
        style={{ width: tile, height: tile, borderRadius: Math.round(tile * 0.3) }}
      />
    ) : (
      <Placeholder size={tile} className={mobile ? undefined : 'mx-auto'} />
    )
    body = (
      <>
        <Alert tone="warn" role="status" icon={<IconClock size={20} />} title={t('logo.lapsedTitle', { date: date(logo.lapsed_at) })}>
          {t('logo.lapsedText')}
        </Alert>
        {mobile ? (
          <div className="flex items-center gap-3 rounded-[14px] bg-sf2 p-3">
            {hidden}
            {arrow}
            {initials}
            <span className="min-w-0 flex-1 text-[13px] leading-[1.4] text-tx2">{t('logo.nowMobile')}</span>
          </div>
        ) : (
          <Compare
            left={hidden}
            leftLabel={t('logo.hidden')}
            leftMuted
            arrow={arrow}
            right={initials}
            rightLabel={t('logo.now')}
          />
        )}
        <Price mobile={mobile} />
        {payButton(t('logo.renew'))}
        {payStatus}
        <Facts>
          {logo.image_url && (
            <Fact>
              {t('logo.kept')}
              {!mobile && (
                <>
                  {' '}
                  {t('logo.keptDelete')}{' '}
                  <button
                    type="button"
                    onClick={askRemove}
                    className="inline border-0 bg-transparent p-0 font-semibold text-ac hover:text-tx"
                  >
                    {t('logo.keptDeleteLink')}
                  </button>
                  .
                </>
              )}
            </Fact>
          )}
          <Fact>{t('logo.fact.terms')}</Fact>
        </Facts>
      </>
    )
  } else {
    body = (
      <>
        {!mobile && <p className="m-0 -mt-1.5 text-sm leading-normal text-tx2">{t('logo.lockedText')}</p>}
        {mobile ? (
          <div className="flex items-center gap-3 rounded-[14px] bg-sf2 p-3">
            {initials}
            {arrow}
            <Placeholder size={tile} />
            <span className="min-w-0 flex-1 text-[13px] leading-[1.4] text-tx2">{t('logo.compareMobile')}</span>
          </div>
        ) : (
          <Compare
            left={initials}
            leftLabel={t('logo.today')}
            arrow={arrow}
            right={<Placeholder size={tile} className="mx-auto" />}
            rightLabel={t('logo.withLogo')}
          />
        )}
        <Price mobile={mobile} renews />
        <Facts label={t('logo.factsAria')}>
          {mobile ? (
            <>
              <Fact>
                <Strong>{t('logo.fact.cosmeticStrongMobile')}</Strong> {t('logo.fact.cosmeticMobile')}
              </Fact>
              <Fact>
                <Strong>{t('logo.fact.supportStrongMobile')}</Strong> <Strong>{t('logo.fact.refundMobile')}</Strong>
              </Fact>
              <Fact>{t('logo.fact.lapseMobile')}</Fact>
            </>
          ) : (
            <>
              <Fact>
                <Strong>{t('logo.fact.cosmeticStrong')}</Strong> {t('logo.fact.cosmetic')}
              </Fact>
              <Fact>
                <Strong>{t('logo.fact.supportStrong')}</Strong> {t('logo.fact.support')}
              </Fact>
              <Fact>
                <Strong>{t('logo.fact.refundStrong')}</Strong> {t('logo.fact.refund')}
              </Fact>
              <Fact>{t('logo.fact.lapse')}</Fact>
            </>
          )}
        </Facts>
        {payButton(t('logo.pay'))}
        {payStatus ?? <p className="m-0 -mt-1.5 text-xs leading-[1.45] text-tx3">{t('logo.payNote')}</p>}
      </>
    )
  }

  return (
    <section
      aria-label={t('logo.title')}
      className={cx(
        'box-border flex min-w-0 flex-col rounded-2xl border border-bd bg-sf',
        mobile ? 'gap-3 px-3.5 pt-3.5 pb-4' : 'flex-[1_1_400px] gap-4 px-5 pt-[18px] pb-5',
      )}
    >
      <div className="flex items-center gap-2.5">
        <h2 className="m-0 flex-1 text-lg font-semibold">{t('logo.title')}</h2>
        {pill}
      </div>
      {body}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
    </section>
  )
}

/** Dashed square where the logo goes. */
function Placeholder({ size, className }: { size: number; className?: string }): ReactElement {
  return (
    <span
      aria-hidden="true"
      className={cx('box-border flex shrink-0 items-center justify-center border-[1.5px] border-dashed border-tx3 text-tx3', className)}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}
    >
      <IconImage size={size >= 56 ? 24 : 22} />
    </span>
  )
}

function Compare(props: {
  left: ReactNode
  leftLabel: string
  leftMuted?: boolean
  arrow: ReactNode
  right: ReactNode
  rightLabel: string
}): ReactElement {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-[14px] bg-sf2 px-3 py-4 text-center">
      <div>
        {props.left}
        <div className={cx('mt-2 text-xs font-semibold', props.leftMuted ? 'text-tx3' : 'text-tx2')}>{props.leftLabel}</div>
      </div>
      {props.arrow}
      <div>
        {props.right}
        <div className="mt-2 text-xs font-semibold text-tx2">{props.rightLabel}</div>
      </div>
    </div>
  )
}

function Price({ mobile, renews }: { mobile: boolean; renews?: boolean }): ReactElement {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className={cx('font-display leading-[1.1] font-bold', mobile ? 'text-[26px]' : 'text-[28px]')}>{t('logo.price')}</span>
      <span className="text-sm text-tx2">{t('logo.perYear')}</span>
      {renews && (
        <>
          <span className="flex-1" />
          <span className="text-xs text-tx3">{t('logo.renewsYearly')}</span>
        </>
      )}
    </div>
  )
}

function Facts({ label, children }: { label?: string; children: ReactNode }): ReactElement {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-2 p-0 text-[13px] leading-[1.45] text-tx2">
      {children}
    </ul>
  )
}

function Fact({ children }: { children: ReactNode }): ReactElement {
  return (
    <li className="flex items-start gap-2.5">
      <span aria-hidden="true" className="mt-[7px] size-[5px] shrink-0 rounded-full bg-tx3" />
      <span>{children}</span>
    </li>
  )
}

function Strong({ children }: { children: ReactNode }): ReactElement {
  return <span className="font-semibold text-tx">{children}</span>
}
