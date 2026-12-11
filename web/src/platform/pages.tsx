// Platform owner UI (lazy chunk, English only), PlatformGyms artboard: gyms table, new/edit gym form, roles.
import { Link, Outlet } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactElement, type ReactNode } from 'react'
import { useLogout } from '@/api/auth'
import { useApiErrorText } from '@/api/errors'
import { useAuthedMe } from '@/api/me'
import { formatDate } from '@/i18n/format'
import { useDocumentLang } from '@/i18n/locale'
import { platformT as t } from '@/i18n/platform'
import { platformEn } from '@/i18n/platform.en'
import { cx } from '@/lib/cx'
import { initials } from '@/lib/initials'
import { contactLine, panelLinks } from '@/lib/session'
import { COUNTRIES, countryInfo, isCountryCode, type CountryCode } from '@/lib/phone'
import { ColorSwatches, PALETTE, type PaletteKey } from '@/ui/ColorSwatches'
import {
  Alert,
  AppIcon,
  AppShell,
  Avatar,
  Button,
  Dialog,
  EmptyState,
  FieldHint,
  IconBuilding,
  IconButton,
  IconCalendarCheck,
  IconClose,
  IconLogout,
  IconMore,
  IconPlus,
  IconShieldCheck,
  IconUser,
  IconUsers,
  Input,
  Label,
  PageHeader,
  PhoneInput,
  Select,
  SidebarPerson,
  sidebarItemClass,
  Spinner,
  StatusPill,
  toast,
  type StatusTone,
} from '@/ui'
import { useCreateGym, usePlatformGyms, useSetGymSuspended, useUpdateGym, type PlatformGym } from './api'
import {
  defaultTimezone,
  gymStatusKind,
  isNewSelfGym,
  isValidSlug,
  matchesGymFilter,
  shortDay,
  slugify,
  timezoneLabel,
  timezoneOptions,
  type GymFilter,
  type GymStatusKind,
} from './lib/gym'

export function PlatformLayout(): ReactElement {
  useDocumentLang('en')
  const me = useAuthedMe()
  const logout = useLogout()
  const panels = panelLinks(me)
  return (
    <AppShell
      navLabel={t('nav.aria')}
      sidebarHeader={
        <div className="flex items-center gap-2.5 p-2">
          <AppIcon size={36} />
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[15px] font-bold">DondeTurno</span>
            <span className="block text-xs text-tx3">{t('brand.sub')}</span>
          </span>
        </div>
      }
      sidebarNav={
        <>
          <Link to="/platform" activeOptions={{ exact: true }} className={sidebarItemClass}>
            <IconBuilding size={20} />
            {t('nav.gyms')}
          </Link>
          <Link to="/platform/admins" className={sidebarItemClass}>
            <IconShieldCheck size={20} />
            {t('nav.admins')}
          </Link>
          {(panels.staff.length > 0 || panels.student) && <div role="separator" className="mx-3 my-2 h-px bg-bd" />}
          {panels.staff.map((m) => (
            <Link key={m.id} to="/admin/$slug/horarios" params={{ slug: m.gym.slug }} className={sidebarItemClass}>
              <IconShieldCheck size={20} />
              <span className="min-w-0 truncate">{t('nav.adminPanel', { gym: m.gym.name })}</span>
            </Link>
          ))}
          {panels.student && (
            <Link to="/" activeOptions={{ exact: true }} className={sidebarItemClass}>
              <IconCalendarCheck size={20} />
              {t('nav.myCalendar')}
            </Link>
          )}
        </>
      }
      sidebarFooter={
        <SidebarPerson
          avatar={<Avatar name="DondeTurno" size={36} />}
          name={t('owner')}
          sub={contactLine(me.user)}
          action={
            <IconButton label={t('logout')} disabled={logout.isPending} onClick={() => logout.mutate()}>
              <IconLogout size={18} />
            </IconButton>
          }
        />
      }
    >
      <Outlet />
    </AppShell>
  )
}

const STATUS: Record<GymStatusKind, { tone: StatusTone; label: () => string }> = {
  active: { tone: 'ok', label: () => t('gyms.status.active') },
  suspended: { tone: 'danger', label: () => t('gyms.status.suspended') },
  pending: { tone: 'warn', label: () => t('gyms.status.pending') },
}

const COLOR_NAMES: Record<PaletteKey, string> = {
  red: t('color.red'),
  orange: t('color.orange'),
  amber: t('color.amber'),
  green: t('color.green'),
  teal: t('color.teal'),
  sky: t('color.sky'),
  blue: t('color.blue'),
  violet: t('color.violet'),
  pink: t('color.pink'),
  gray: t('color.gray'),
}

// The board's columns: gym, admins, students, logo, status.
const COLUMNS = 'minmax(210px, 2.1fr) minmax(0, 1.8fr) minmax(0, 0.9fr) minmax(0, 1.2fr) minmax(0, 1fr) 56px'

/** Logo column: "Paid · until Dec 10, 2027", "Lapsed · since Dec 3, 2026" or "—". */
function LogoCell({ g }: { g: PlatformGym }): ReactElement {
  const { state, paid_until, lapsed_at } = g.logo
  if (state === 'none') return <span className="text-tx3">{t('dash')}</span>
  const paid = state === 'active'
  const when = paid ? paid_until : lapsed_at
  return (
    <span className="min-w-0">
      <StatusPill tone={paid ? 'ok' : 'warn'}>{paid ? t('gyms.logo.paid') : t('gyms.logo.lapsed')}</StatusPill>
      {when && (
        <span className="mt-0.5 block text-xs whitespace-nowrap text-tx3">
          {paid ? t('gyms.logo.until', { date: formatDate(when, g.timezone, 'en') }) : t('gyms.logo.since', { date: formatDate(when, g.timezone, 'en') })}
        </span>
      )}
    </span>
  )
}

function usePlatformErrorText(): (err: unknown) => string {
  return useApiErrorText(platformEn, 'en')
}

export function adminsText(g: PlatformGym): string {
  if (g.admins.length === 0) return t('gyms.noAdmins')
  return g.admins
    .map((a) => {
      const who = a.full_name.trim() || contactLine(a)
      return a.first_login_at ? who : t('gyms.pending', { who })
    })
    .join(', ')
}

function GymBadge({ g }: { g: Pick<PlatformGym, 'name' | 'color' | 'logo_url'> }): ReactElement {
  if (g.logo_url) return <img src={g.logo_url} alt="" className="size-[38px] shrink-0 rounded-[11px] object-cover" />
  return (
    <span
      aria-hidden="true"
      className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] text-sm font-bold text-tx"
      style={{ background: `color-mix(in srgb, ${g.color} 20%, var(--sf))` }}
    >
      {initials(g.name, 'place')}
    </span>
  )
}

function LoadState({ error, onRetry }: { error?: unknown; onRetry: () => void }): ReactElement {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center text-sm text-tx3" role="status">
      {error ? (
        <>
          <span>{t('loadError')}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t('retry')}
          </Button>
        </>
      ) : (
        <Spinner size={24} className="text-ac" />
      )}
    </div>
  )
}

export function GymsPage(): ReactElement {
  const gyms = usePlatformGyms()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [filter, setFilter] = useState<GymFilter>('all')
  const all = [...(gyms.data ?? [])].sort((a, b) => a.name.localeCompare(b.name))
  const list = all.filter((g) => matchesGymFilter(g, filter))
  const editing = all.find((g) => g.id === editingId)
  const filters: { key: GymFilter; label: string }[] = [
    { key: 'all', label: t('gyms.filter.all', { n: all.length }) },
    { key: 'self', label: t('gyms.filter.self', { n: all.filter((g) => matchesGymFilter(g, 'self')).length }) },
    { key: 'paid', label: t('gyms.filter.paid', { n: all.filter((g) => matchesGymFilter(g, 'paid')).length }) },
    { key: 'lapsed', label: t('gyms.filter.lapsed', { n: all.filter((g) => matchesGymFilter(g, 'lapsed')).length }) },
  ]

  const newGym = (): void => {
    setEditingId(null)
    document.getElementById('ng-name')?.focus()
  }

  return (
    <>
      <PageHeader
        title={t('gyms.title')}
        description={t('gyms.intro')}
        actions={
          <Button icon={<IconPlus size={18} strokeWidth={2.2} />} onClick={newGym}>
            {t('gyms.new')}
          </Button>
        }
      />
      <div className="flex flex-wrap items-start gap-5">
        <section aria-label={t('gyms.list')} className="min-w-0 flex-[999_1_600px] overflow-hidden rounded-2xl border border-bd bg-sf">
          {gyms.isPending || gyms.isError ? (
            <LoadState error={gyms.error} onRetry={() => void gyms.refetch()} />
          ) : all.length === 0 ? (
            <EmptyState icon={<IconBuilding size={28} />} title={t('gyms.empty.title')}>
              {t('gyms.empty.text')}
            </EmptyState>
          ) : (
            <>
              <div role="group" aria-label={t('gyms.filters')} className="flex flex-wrap items-center gap-1.5 border-b border-bd px-4 py-3.5">
                {filters.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={f.key === filter}
                    onClick={() => setFilter(f.key)}
                    className={cx(
                      'h-9 rounded-[18px] px-3 text-[13px] font-semibold',
                      f.key === filter ? 'border-0 bg-tx text-bg' : 'border border-bd bg-sf text-tx2',
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {list.length === 0 ? (
                <EmptyState>{t('gyms.filter.empty')}</EmptyState>
              ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[760px]">
                  <div className="grid h-10 items-center gap-3 pr-2 pl-4 text-xs font-semibold text-tx3" style={{ gridTemplateColumns: COLUMNS }}>
                    <span>{t('gyms.col.gym')}</span>
                    <span>{t('gyms.col.admins')}</span>
                    <span>{t('gyms.col.students')}</span>
                    <span>{t('gyms.col.logo')}</span>
                    <span>{t('gyms.col.status')}</span>
                    <span />
                  </div>
                  {list.map((g) => {
                    const st = STATUS[gymStatusKind(g)]
                    const c = countryInfo(isCountryCode(g.country) ? g.country : 'UY')
                    return (
                      <div
                        key={g.id}
                        className={cx('grid items-center gap-3 border-t border-bd py-2 pr-2 pl-4 text-sm', g.id === editingId && 'bg-acs')}
                        style={{ gridTemplateColumns: COLUMNS }}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <GymBadge g={g} />
                          <span className="min-w-0">
                            <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                              <span className="truncate">{g.name}</span>
                              {isNewSelfGym(g) && (
                                <span className="shrink-0 rounded-lg bg-acs px-[7px] py-px text-[11px] font-semibold text-ac">{t('gyms.newBadge')}</span>
                              )}
                            </span>
                            <span className="block truncate text-xs text-tx3">
                              {c.flag} {c.name.en} · /g/{g.slug}
                            </span>
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] leading-[1.4] [overflow-wrap:anywhere] text-tx2">{adminsText(g)}</span>
                          <span className="block truncate text-xs text-tx3">
                            {g.origin === 'self'
                              ? t('gyms.origin.self', { date: shortDay(g.created_at, g.timezone) })
                              : t('gyms.origin.platform', { date: shortDay(g.created_at, g.timezone) })}
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-tx2 tabular-nums">{g.student_count}</span>
                          <span className="block text-xs whitespace-nowrap text-tx3">{t('gyms.schedules', { n: g.schedule_count })}</span>
                        </span>
                        <LogoCell g={g} />
                        <span>
                          <StatusPill tone={st.tone}>{st.label()}</StatusPill>
                        </span>
                        <IconButton label={t('gyms.moreAria', { name: g.name })} onClick={() => setEditingId(g.id)}>
                          <IconMore size={18} />
                        </IconButton>
                      </div>
                    )
                  })}
                </div>
              </div>
              )}
            </>
          )}
        </section>

        <div className="flex flex-[1_1_320px] flex-col gap-5">
          <GymForm key={editing ? editing.id : 'new'} gym={editing} onDone={() => setEditingId(null)} />
          <RolesCard />
        </div>
      </div>
    </>
  )
}

function GymForm({ gym, onDone }: { gym?: PlatformGym; onDone: () => void }): ReactElement {
  const initialCountry: CountryCode = gym && isCountryCode(gym.country) ? gym.country : 'UY'
  const [name, setName] = useState(gym?.name ?? '')
  const [slug, setSlug] = useState(gym?.slug ?? '')
  const [slugEdited, setSlugEdited] = useState(!!gym)
  const [country, setCountry] = useState<CountryCode>(initialCountry)
  const [timezone, setTimezone] = useState(gym?.timezone ?? defaultTimezone(initialCountry))
  const [color, setColor] = useState(gym?.color.toUpperCase() ?? PALETTE[5].color)
  const [adminName, setAdminName] = useState('')
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>(initialCountry)
  const [phone, setPhone] = useState('')
  const [touched, setTouched] = useState(false)
  const [suspendOpen, setSuspendOpen] = useState(false)
  const create = useCreateGym()
  const update = useUpdateGym()
  const setSuspended = useSetGymSuspended()
  const errorText = usePlatformErrorText()
  const [error, setError] = useState<string | null>(null)

  const nameErr = touched && !name.trim()
  const slugErr = touched && !isValidSlug(slug)
  const phoneErr = touched && !gym && !phone.trim()

  const changeName = (v: string): void => {
    setName(v)
    if (!slugEdited) setSlug(slugify(v))
  }

  const changeCountry = (c: CountryCode): void => {
    setCountry(c)
    setTimezone(defaultTimezone(c))
    if (!phone.trim()) setPhoneCountry(c)
  }

  const submit = (e: FormEvent): void => {
    e.preventDefault()
    setTouched(true)
    setError(null)
    if (!name.trim() || !isValidSlug(slug) || (!gym && !phone.trim())) return
    if (!gym) {
      create.mutate(
        {
          name: name.trim(),
          slug,
          country,
          timezone,
          color,
          admin: { phone: { country: phoneCountry, phone: phone.trim() }, ...(adminName.trim() ? { full_name: adminName.trim() } : {}) },
        },
        {
          onSuccess: (g) => {
            toast(t('form.created', { name: g.name }), { tone: 'success' })
            setName('')
            setSlug('')
            setSlugEdited(false)
            setAdminName('')
            setPhone('')
            setTouched(false)
          },
          onError: (err) => setError(errorText(err)),
        },
      )
      return
    }
    const body = {
      ...(name.trim() !== gym.name ? { name: name.trim() } : {}),
      ...(slug !== gym.slug ? { slug } : {}),
      ...(country !== gym.country ? { country } : {}),
      ...(timezone !== gym.timezone ? { timezone } : {}),
      ...(color !== gym.color.toUpperCase() ? { color } : {}),
    }
    if (Object.keys(body).length === 0) return onDone()
    update.mutate(
      { id: gym.id, body },
      {
        onSuccess: () => {
          toast(t('form.saved'), { tone: 'success' })
          onDone()
        },
        onError: (err) => setError(errorText(err)),
      },
    )
  }

  const changeSuspended = (suspended: boolean): void => {
    if (!gym) return
    setSuspended.mutate(
      { id: gym.id, suspended },
      {
        onSuccess: (g) => {
          setSuspendOpen(false)
          toast(suspended ? t('suspend.done', { name: g.name }) : t('resume.done', { name: g.name }))
        },
        onError: (err) => toast(errorText(err), { tone: 'danger' }),
      },
    )
  }

  return (
    <section aria-label={gym ? t('form.editTitle') : t('form.newTitle')} className="rounded-2xl border border-bd bg-sf px-5 pt-[18px] pb-5">
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <div className="flex items-center gap-2.5">
          <h2 className="m-0 min-w-0 flex-1 text-lg font-semibold">{gym ? t('form.editTitle') : t('form.newTitle')}</h2>
          {gym && (
            <IconButton label={t('close')} onClick={onDone} className="-my-2 -mr-2">
              <IconClose size={18} />
            </IconButton>
          )}
        </div>
        {gym && (
          <div className="flex items-center gap-3 rounded-xl bg-sf2 px-3 py-2.5 text-[13px] text-tx2">
            <IconUsers size={18} className="shrink-0 text-tx3" />
            <span className="min-w-0 flex-1">
              <span className="block">{t('gym.counts', { students: gym.student_count, schedules: gym.schedule_count })}</span>
              <span className="block text-xs text-tx3">{t('gym.createdAt', { date: formatDate(gym.created_at, gym.timezone, 'en') })}</span>
            </span>
          </div>
        )}
        <div>
          <Label htmlFor="ng-name">{t('form.name')}</Label>
          <Input
            id="ng-name"
            value={name}
            maxLength={120}
            placeholder={t('form.namePh')}
            invalid={nameErr}
            aria-describedby={nameErr ? 'ng-name-err' : undefined}
            onChange={(e) => changeName(e.target.value)}
          />
          {nameErr && <FieldErr id="ng-name-err">{t('form.err.name')}</FieldErr>}
        </div>
        <div>
          <Label htmlFor="ng-slug">{t('form.slug')}</Label>
          <div
            className={cx(
              'box-border flex h-11 items-center overflow-hidden rounded-xl bg-sf',
              slugErr ? 'border-[1.5px] border-dng' : 'border border-bd focus-within:border-ac',
            )}
          >
            <span className="pr-1 pl-3 text-sm whitespace-nowrap text-tx3">{t('form.slugPrefix')}</span>
            <input
              id="ng-slug"
              value={slug}
              maxLength={50}
              placeholder={t('form.slugPh')}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={slugErr || undefined}
              aria-describedby="ng-slug-hint"
              onChange={(e) => {
                setSlugEdited(true)
                setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))
              }}
              className="h-full min-w-0 flex-1 border-0 bg-transparent pr-3 text-sm text-tx outline-none focus-visible:outline-none"
            />
          </div>
          {slugErr ? (
            <FieldErr id="ng-slug-hint">{t('form.err.slug')}</FieldErr>
          ) : (
            <FieldHint id="ng-slug-hint">{gym && slug !== gym.slug ? t('form.slugChangeHint') : t('form.slugHint')}</FieldHint>
          )}
        </div>
        <div>
          <Label htmlFor="ng-country">{t('form.country')}</Label>
          <Select id="ng-country" value={country} onChange={(e) => isCountryCode(e.target.value) && changeCountry(e.target.value)}>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name.en}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="ng-tz">{t('form.timezone')}</Label>
          <Select id="ng-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
            {timezoneOptions(country, timezone).map((tz) => (
              <option key={tz} value={tz}>
                {timezoneLabel(tz)}
              </option>
            ))}
          </Select>
        </div>
        <ColorSwatches
          value={color}
          onChange={setColor}
          legend={t('form.color')}
          labelOf={(k) => COLOR_NAMES[k]}
          customLabel={t('color.custom')}
        />
        {!gym && (
          <>
            <div>
              <Label htmlFor="ng-admin-name">{t('form.adminName')}</Label>
              <Input
                id="ng-admin-name"
                value={adminName}
                maxLength={120}
                autoComplete="off"
                placeholder={t('form.adminNamePh')}
                onChange={(e) => setAdminName(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="ng-admin">{t('form.adminPhone')}</Label>
              <PhoneInput
                id="ng-admin"
                size="md"
                country={phoneCountry}
                onCountryChange={setPhoneCountry}
                value={phone}
                onValueChange={setPhone}
                countryLabel={t('form.countryCode')}
                locale="en"
                invalid={phoneErr}
                describedBy="ng-admin-hint"
              />
              {phoneErr ? (
                <FieldErr id="ng-admin-hint">{t('form.err.phone')}</FieldErr>
              ) : (
                <FieldHint id="ng-admin-hint">{t('form.adminPhoneHint')}</FieldHint>
              )}
            </div>
          </>
        )}
        {gym && gym.admins.length > 0 && (
          <div>
            <div className="lbl">{t('gym.admins')}</div>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {gym.admins.map((a) => (
                <li key={a.membership_id} className="flex items-center gap-2.5 text-sm">
                  <Avatar name={a.full_name || '?'} size={28} />
                  <span className="min-w-0 flex-1 truncate">{a.full_name || t('admins.noName')}</span>
                  <span className="truncate text-xs text-tx3 tabular-nums">{contactLine(a)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex gap-2.5">
          {gym && (
            <Button variant="outline" onClick={onDone}>
              {t('cancel')}
            </Button>
          )}
          <Button type="submit" className="flex-1" loading={create.isPending || update.isPending}>
            {gym ? t('form.save') : t('form.create')}
          </Button>
        </div>
        {gym && (
          <div className="flex items-center gap-3 border-t border-bd pt-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{t('gym.status')}</div>
              <div className="text-xs leading-[1.4] text-tx3">{t('gym.suspendHint')}</div>
            </div>
            {gym.status === 'suspended' ? (
              <Button variant="secondary" size="sm" loading={setSuspended.isPending} onClick={() => changeSuspended(false)}>
                {t('gym.resume')}
              </Button>
            ) : (
              <Button variant="danger" size="sm" onClick={() => setSuspendOpen(true)}>
                {t('gym.suspend')}
              </Button>
            )}
          </div>
        )}
      </form>
      {gym && (
        <Dialog
          open={suspendOpen}
          onClose={() => !setSuspended.isPending && setSuspendOpen(false)}
          title={t('suspend.title', { name: gym.name })}
          closeLabel={t('close')}
          footer={
            <>
              <Button variant="outline" onClick={() => setSuspendOpen(false)} disabled={setSuspended.isPending}>
                {t('cancel')}
              </Button>
              <Button variant="danger" className="flex-1 bg-dbg" loading={setSuspended.isPending} onClick={() => changeSuspended(true)}>
                {t('suspend.confirm')}
              </Button>
            </>
          }
        >
          <p className="m-0 text-sm leading-normal text-tx2">{t('suspend.text')}</p>
        </Dialog>
      )}
    </section>
  )
}

function FieldErr({ id, children }: { id?: string; children: ReactNode }): ReactElement {
  return (
    <span id={id} className="mt-1.5 block text-xs leading-[1.4] font-medium text-dng">
      {children}
    </span>
  )
}

function RoleRow({ icon, accent, title, text }: { icon: ReactNode; accent?: boolean; title: string; text: string }): ReactElement {
  return (
    <div className="flex gap-3">
      <span
        className={cx(
          'flex size-8 shrink-0 items-center justify-center rounded-[10px]',
          accent ? 'bg-acs text-ac' : 'bg-sf2 text-tx2',
        )}
      >
        {icon}
      </span>
      <div className="text-[13px] leading-[1.45] text-tx2">
        <div className="text-sm font-semibold text-tx">{title}</div>
        {text}
      </div>
    </div>
  )
}

function RolesCard(): ReactElement {
  return (
    <section aria-label={t('roles.title')} className="flex flex-col gap-3.5 rounded-2xl border border-bd bg-sf px-5 py-[18px]">
      <h2 className="m-0 text-base font-semibold">{t('roles.title')}</h2>
      <RoleRow icon={<IconBuilding size={17} />} title={t('roles.owner')} text={t('roles.ownerText')} />
      <RoleRow icon={<IconShieldCheck size={17} />} accent title={t('roles.admin')} text={t('roles.adminText')} />
      <RoleRow icon={<IconUsers size={17} />} title={t('roles.teacher')} text={t('roles.teacherText')} />
      <RoleRow icon={<IconUser size={17} />} title={t('roles.student')} text={t('roles.studentText')} />
    </section>
  )
}

const ADMIN_COLUMNS = 'minmax(200px, 2fr) 1.4fr 1.6fr 1fr'

export function AdminsPage(): ReactElement {
  const gyms = usePlatformGyms()
  const rows = (gyms.data ?? [])
    .flatMap((g) => g.admins.map((a) => ({ a, g })))
    .sort((x, y) => x.g.name.localeCompare(y.g.name) || x.a.full_name.localeCompare(y.a.full_name))
  return (
    <>
      <PageHeader title={t('admins.title')} description={t('admins.intro')} />
      <section aria-label={t('admins.list')} className="overflow-hidden rounded-2xl border border-bd bg-sf">
        {gyms.isPending || gyms.isError ? (
          <LoadState error={gyms.error} onRetry={() => void gyms.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState>{t('admins.empty')}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid h-11 items-center gap-3 pr-4 pl-4 text-xs font-semibold text-tx3" style={{ gridTemplateColumns: ADMIN_COLUMNS }}>
                <span>{t('admins.col.admin')}</span>
                <span>{t('admins.col.phone')}</span>
                <span>{t('admins.col.gym')}</span>
                <span>{t('admins.col.status')}</span>
              </div>
              {rows.map(({ a, g }) => (
                <div
                  key={a.membership_id}
                  className="grid min-h-[52px] items-center gap-3 border-t border-bd py-2 pr-4 pl-4 text-sm"
                  style={{ gridTemplateColumns: ADMIN_COLUMNS }}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={a.full_name || '?'} size={36} />
                    <span className={cx('truncate font-semibold', !a.full_name && 'font-normal text-tx3')}>
                      {a.full_name || t('admins.noName')}
                    </span>
                  </span>
                  <span className="truncate whitespace-nowrap text-tx2 tabular-nums">{contactLine(a)}</span>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: g.color }} />
                    <span className="truncate text-tx2">{g.name}</span>
                  </span>
                  <span>
                    <StatusPill tone={a.first_login_at ? 'ok' : 'warn'}>
                      {a.first_login_at ? t('admins.signedIn') : t('admins.pending')}
                    </StatusPill>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </>
  )
}
