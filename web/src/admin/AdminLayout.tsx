// Admin panel layout (lazy chunk): desktop sidebar as in AdminSchedule/AdminStudents, phones get the
// AdminMobile* layout (page header + glass bottom nav). Teachers see the same panel without "Equipo".
import { Link, Outlet, useNavigate } from '@tanstack/react-router'
import { useState, type ReactElement, type ReactNode } from 'react'
import { useLogout } from '@/api/auth'
import { useAuthedMe } from '@/api/me'
import type { Membership } from '@/api/types'
import { GymSuspended, NotFoundScreen } from '@/app/screens'
import { adminT as t } from '@/i18n/admin'
import { useDocumentLang } from '@/i18n/locale'
import { formatPhone } from '@/lib/phone'
import { membershipsWithRole } from '@/lib/session'
import {
  AppShell,
  Avatar,
  GlassNav,
  GlassNavItemContent,
  glassNavItemClass,
  GymTile,
  IconButton,
  IconCalendar,
  IconChevronDown,
  IconChevronsUpDown,
  IconLayers,
  IconLogout,
  IconShieldCheck,
  IconUsers,
  Menu,
  MenuItem,
  MenuLabel,
  MenuRadioItem,
  MenuSeparator,
  PageHeader,
  SidebarPerson,
  sidebarItemClass,
} from '@/ui'
import { roleLabel, useAdminMembership } from './common'

export function AdminLayout(): ReactElement {
  useDocumentLang('es')
  const me = useAuthedMe()
  const membership = useAdminMembership()
  const logout = useLogout()
  if (!membership) return <NotFoundScreen />
  if (membership.gym.status === 'suspended') return <GymSuspended membership={membership} locale="es" />
  const slug = membership.gym.slug
  const isAdmin = membership.role === 'admin'

  return (
    <AppShell
      navLabel={t('nav.aria')}
      sidebarHeader={<GymSwitcher membership={membership} />}
      sidebarNav={
        <>
          <Link to="/admin/$slug/horarios" params={{ slug }} className={sidebarItemClass}>
            <IconCalendar size={20} />
            {t('nav.schedule')}
          </Link>
          <Link to="/admin/$slug/actividades" params={{ slug }} className={sidebarItemClass}>
            <IconLayers size={20} />
            {t('nav.activities')}
          </Link>
          <Link to="/admin/$slug/estudiantes" params={{ slug }} className={sidebarItemClass}>
            <IconUsers size={20} />
            {t('nav.students')}
          </Link>
          {isAdmin && (
            <Link to="/admin/$slug/equipo" params={{ slug }} className={sidebarItemClass}>
              <IconShieldCheck size={20} />
              {t('nav.staff')}
            </Link>
          )}
        </>
      }
      sidebarFooter={
        <SidebarPerson
          avatar={<Avatar name={membership.full_name} photoUrl={me.user.photo_url} size={36} />}
          name={membership.full_name}
          sub={formatPhone(me.user.phone)}
          action={
            <IconButton label={t('logout')} disabled={logout.isPending} onClick={() => logout.mutate()}>
              <IconLogout size={18} />
            </IconButton>
          }
        />
      }
      mobileNav={
        <GlassNav label={t('nav.aria')} columns={isAdmin ? 4 : 3}>
          <Link to="/admin/$slug/horarios" params={{ slug }} className={glassNavItemClass}>
            <GlassNavItemContent icon={<IconCalendar size={22} />} label={t('nav.schedule')} />
          </Link>
          <Link to="/admin/$slug/actividades" params={{ slug }} className={glassNavItemClass}>
            <GlassNavItemContent icon={<IconLayers size={22} />} label={t('nav.activities')} />
          </Link>
          <Link to="/admin/$slug/estudiantes" params={{ slug }} className={glassNavItemClass}>
            <GlassNavItemContent icon={<IconUsers size={22} />} label={t('nav.students')} />
          </Link>
          {isAdmin && (
            <Link to="/admin/$slug/equipo" params={{ slug }} className={glassNavItemClass}>
              <GlassNavItemContent icon={<IconShieldCheck size={22} />} label={t('nav.staff')} />
            </Link>
          )}
        </GlassNav>
      }
    >
      <Outlet />
    </AppShell>
  )
}

/** Staff memberships, one per gym (admin preferred), for the gym switcher. */
function staffGyms(memberships: Membership[]): Membership[] {
  const out: Membership[] = []
  for (const m of memberships) {
    const i = out.findIndex((x) => x.gym.id === m.gym.id)
    if (i === -1) out.push(m)
    else if (m.role === 'admin') out[i] = m
  }
  return out
}

function GymMenuItems({ membership, onPick }: { membership: Membership; onPick: () => void }): ReactElement {
  const me = useAuthedMe()
  const navigate = useNavigate()
  const gyms = staffGyms(membershipsWithRole(me, ['admin', 'teacher']))
  return (
    <>
      <MenuLabel>{t('gym.switchTitle')}</MenuLabel>
      {gyms.map((m) => (
        <MenuRadioItem
          key={m.id}
          checked={m.gym.id === membership.gym.id}
          leading={<GymTile name={m.gym.name} color={m.gym.color} logoUrl={m.gym.logo_url} size={32} />}
          title={m.gym.name}
          subtitle={roleLabel(m)}
          onClick={() => {
            onPick()
            void navigate({ to: '/admin/$slug/horarios', params: { slug: m.gym.slug } })
          }}
        />
      ))}
    </>
  )
}

/** Sidebar gym button; opens a menu when the person is staff in more than one gym. */
function GymSwitcher({ membership }: { membership: Membership }): ReactElement {
  const me = useAuthedMe()
  const [open, setOpen] = useState(false)
  const canSwitch = staffGyms(membershipsWithRole(me, ['admin', 'teacher'])).length > 1
  return (
    <>
      <button
        type="button"
        aria-label={t('gym.switch')}
        aria-haspopup={canSwitch ? 'menu' : undefined}
        disabled={!canSwitch}
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2.5 rounded-[14px] border border-bd bg-bg p-2 text-left text-tx disabled:cursor-default"
      >
        <GymTile name={membership.gym.name} color={membership.gym.color} logoUrl={membership.gym.logo_url} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{membership.gym.name}</span>
          <span className="block text-xs text-tx3">{roleLabel(membership)}</span>
        </span>
        {canSwitch && <IconChevronsUpDown size={16} className="text-tx3" />}
      </button>
      <Menu
        open={open}
        onClose={() => setOpen(false)}
        closeLabel={t('gym.switch')}
        label={t('gym.switchTitle')}
        className="top-[76px] left-3.5 w-[260px]"
      >
        <GymMenuItems membership={membership} onPick={() => setOpen(false)} />
      </Menu>
    </>
  )
}

/**
 * Page header of the admin pages. On phones the eyebrow ("Náutico Ribera · Admin") opens the account
 * menu (switch gym, log out), since there is no sidebar there.
 */
export function AdminPageHeader({
  membership,
  title,
  description,
  actions,
  mobileAction,
}: {
  membership: Membership
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  mobileAction?: ReactNode
}): ReactElement {
  const logout = useLogout()
  const [open, setOpen] = useState(false)
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={actions}
        mobileAction={mobileAction}
        eyebrow={
          <button
            type="button"
            aria-haspopup="menu"
            aria-label={t('account.menu')}
            onClick={() => setOpen(true)}
            className="-mx-1 inline-flex items-center gap-1 rounded-lg border-0 bg-transparent px-1 py-0.5 text-[13px] font-medium text-tx3"
          >
            {membership.gym.name} · {roleLabel(membership, true)}
            <IconChevronDown size={14} />
          </button>
        }
      />
      <Menu
        open={open}
        onClose={() => setOpen(false)}
        closeLabel={t('close')}
        label={t('account.menu')}
        className="top-[52px] left-4 w-[min(300px,calc(100%-32px))]"
      >
        <GymMenuItems membership={membership} onPick={() => setOpen(false)} />
        <MenuSeparator />
        <MenuItem icon={<IconLogout size={20} />} tone="danger" disabled={logout.isPending} onClick={() => logout.mutate()}>
          {t('logout')}
        </MenuItem>
      </Menu>
    </>
  )
}
