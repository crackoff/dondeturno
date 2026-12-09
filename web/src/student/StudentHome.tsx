// Student app shell (placeholder for phase 2): glass header, empty calendar, glass bottom nav and the
// "Cuenta" menu with language switch, gyms and logout, following the Main / StudentMenu artboards.
import { useNavigate, useParams } from '@tanstack/react-router'
import { useEffect, useState, type ReactElement } from 'react'
import { useLogout } from '@/api/auth'
import { useAuthedMe, useChangeLocale } from '@/api/me'
import type { Me, Membership } from '@/api/types'
import { GymSuspended } from '@/app/screens'
import type { Locale } from '@/i18n/core'
import { formatMonthYear } from '@/i18n/format'
import { useDocumentLang, useLocale } from '@/i18n/locale'
import { useStudentT } from '@/i18n/student'
import { formatPhone } from '@/lib/phone'
import { defaultStudentMembership, findStudentMembership, membershipsWithRole, rememberLastGym } from '@/lib/session'
import {
  Alert,
  Avatar,
  Button,
  EmptyState,
  GlassCard,
  GlassNav,
  GlassNavButton,
  GymTile,
  IconCalendar,
  IconCalendarCheck,
  IconCamera,
  IconExit,
  IconGlobe,
  Menu,
  MenuItem,
  MenuLabel,
  MenuRadioItem,
  MenuSeparator,
  MessageScreen,
  Segmented,
} from '@/ui'

type View = 'all' | 'mine'

export function StudentHome(): ReactElement {
  const me = useAuthedMe()
  const t = useStudentT()
  const locale = useLocale()
  useDocumentLang(locale)
  const logout = useLogout()
  const { gymSlug } = useParams({ strict: false })
  const membership = gymSlug ? findStudentMembership(me, gymSlug) : defaultStudentMembership(me)
  const slug = membership?.gym.slug

  useEffect(() => {
    if (slug) rememberLastGym(slug)
  }, [slug])

  if (!membership) {
    return (
      <MessageScreen
        title={t('noGyms.title')}
        actions={
          <Button variant="outline" size="lg" block loading={logout.isPending} onClick={() => logout.mutate()}>
            {t('menu.logout')}
          </Button>
        }
      >
        {t('noGyms.text')}
      </MessageScreen>
    )
  }
  if (membership.gym.status === 'suspended') return <GymSuspended membership={membership} locale={locale} />
  return <StudentShell me={me} membership={membership} />
}

function StudentShell({ me, membership }: { me: Me; membership: Membership }): ReactElement {
  const t = useStudentT()
  const locale = useLocale()
  const [view, setView] = useState<View>('all')
  const [menuOpen, setMenuOpen] = useState(false)
  const gym = membership.gym

  return (
    <div className="relative mx-auto min-h-dvh max-w-[480px]">
      <GlassCard className="fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-10 mx-auto max-w-[456px] p-2">
        <div className="flex items-center gap-2.5 pl-1">
          <GymTile name={gym.name} color={gym.color} logoUrl={gym.logo_url} size={36} />
          <div className="min-w-0 flex-1">
            <h1 className="m-0 truncate text-[19px] leading-[1.2] font-bold">{gym.name}</h1>
            <div className="mt-px text-[13px] text-tx2">{formatMonthYear(new Date(), gym.timezone, locale)}</div>
          </div>
        </div>
      </GlassCard>

      <main className="px-5 pt-[96px] pb-[116px]">
        {membership.status === 'hold' && (
          <Alert tone="warn" title={t('hold.title')} className="mt-3">
            {t('hold.text')}
          </Alert>
        )}
        {view === 'all' ? (
          <EmptyState title={t('placeholder.title')}>{t('placeholder.text')}</EmptyState>
        ) : (
          <EmptyState>
            {t('bookings.empty1')}
            <br />
            {t('bookings.empty2')}
          </EmptyState>
        )}
      </main>

      <GlassNav label={t('nav.aria')}>
        <GlassNavButton
          active={view === 'all' && !menuOpen}
          aria-pressed={view === 'all'}
          icon={<IconCalendar size={22} />}
          label={t('nav.classes')}
          onClick={() => setView('all')}
        />
        <GlassNavButton
          active={view === 'mine' && !menuOpen}
          aria-pressed={view === 'mine'}
          aria-label={t('nav.bookingsAria', { n: 0 })}
          icon={<IconCalendarCheck size={22} />}
          label={t('nav.bookings')}
          count={0}
          onClick={() => setView('mine')}
        />
        <GlassNavButton
          active={menuOpen}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={t('nav.accountAria', { name: membership.full_name })}
          icon={<Avatar name={membership.full_name} photoUrl={me.user.photo_url} size={24} tone="accent" />}
          label={t('nav.account')}
          onClick={() => setMenuOpen((v) => !v)}
        />
      </GlassNav>

      <AccountMenu open={menuOpen} onClose={() => setMenuOpen(false)} me={me} membership={membership} />
    </div>
  )
}

function AccountMenu({ open, onClose, me, membership }: { open: boolean; onClose: () => void; me: Me; membership: Membership }): ReactElement | null {
  const t = useStudentT()
  const locale = useLocale()
  const changeLocale = useChangeLocale()
  const logout = useLogout()
  const navigate = useNavigate()
  const schools = membershipsWithRole(me, ['student'])

  return (
    <Menu
      open={open}
      onClose={onClose}
      closeLabel={t('menu.close')}
      label={t('nav.account')}
      className="right-[max(16px,calc(50%_-_171px))] bottom-[max(102px,calc(env(safe-area-inset-bottom)_+_80px))] w-[300px] max-w-[calc(100%-32px)]"
    >
      <div className="flex items-center gap-3 px-2.5 pt-2 pb-2.5">
        <Avatar name={membership.full_name} photoUrl={me.user.photo_url} size={44} tone="accent" />
        <div className="min-w-0">
          <div className="text-[15px] font-semibold">{membership.full_name}</div>
          <div className="truncate text-[13px] text-tx3 tabular-nums">{formatPhone(me.user.phone)}</div>
        </div>
      </div>
      <MenuItem icon={<IconCamera size={20} />} onClick={onClose}>
        {t('menu.photo')}
      </MenuItem>
      <div role="group" aria-label={t('menu.language')} className="flex min-h-[52px] items-center gap-3 pr-1 pl-2.5">
        <IconGlobe size={20} className="shrink-0 text-tx2" />
        <span className="min-w-0 flex-1 text-sm font-medium">{t('menu.language')}</span>
        <Segmented<Locale>
          variant="accent"
          label={t('menu.language')}
          value={locale}
          onChange={(l) => changeLocale.mutate(l)}
          options={[
            { value: 'es', label: 'Español', lang: 'es' },
            { value: 'en', label: 'English', lang: 'en' },
          ]}
        />
      </div>
      <MenuSeparator />
      <MenuLabel>{t('menu.schools')}</MenuLabel>
      {schools.map((m) => (
        <MenuRadioItem
          key={m.id}
          checked={m.id === membership.id}
          leading={<GymTile name={m.gym.name} color={m.gym.color} logoUrl={m.gym.logo_url} size={32} />}
          title={m.gym.name}
          onClick={() => {
            onClose()
            void navigate({ to: '/g/$gymSlug', params: { gymSlug: m.gym.slug } })
          }}
        />
      ))}
      <MenuSeparator />
      <MenuItem tone="danger" icon={<IconExit size={20} />} disabled={logout.isPending} onClick={() => logout.mutate()}>
        {t('menu.logout')}
      </MenuItem>
    </Menu>
  )
}
