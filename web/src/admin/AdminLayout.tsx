// Admin panel layout (lazy chunk): desktop sidebar as in AdminSchedule/AdminStudents, phones get the
// AdminMobile* layout (page header + glass bottom nav). Teachers see the same panel without "Equipo" and
// "Escuela". On phones "Escuela" is in the account menu, so the bottom nav keeps four items.
// People who are also students or the platform owner get links there (sidebar; account menu on phones).
import { Link, Outlet, useNavigate } from '@tanstack/react-router'
import { useState, type ReactElement, type ReactNode } from 'react'
import { useLogout } from '@/api/auth'
import { useAuthedMe } from '@/api/me'
import type { Me, Membership } from '@/api/types'
import { GymSuspended, NotFoundScreen } from '@/app/screens'
import { adminT as t } from '@/i18n/admin'
import { useDocumentLang } from '@/i18n/locale'
import { contactLine, panelLinks, staffGyms } from '@/lib/session'
import {
  AppShell,
  Avatar,
  GlassNav,
  GlassNavItemContent,
  glassNavItemClass,
  GymTile,
  IconBuilding,
  IconButton,
  IconCalendar,
  IconCalendarCheck,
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
          {isAdmin && (
            <Link to="/admin/$slug/escuela" params={{ slug }} className={sidebarItemClass}>
              <IconBuilding size={20} />
              {t('nav.school')}
            </Link>
          )}
          <OtherPanelLinks me={me} />
        </>
      }
      sidebarFooter={
        <SidebarPerson
          avatar={<Avatar name={membership.full_name || (me.user.email ?? '')} photoUrl={me.user.photo_url} size={36} />}
          name={membership.full_name || contactLine(me.user)}
          sub={membership.full_name ? contactLine(me.user) : ''}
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

/** Sidebar links to the student calendar and the platform, for people who have those roles. */
function OtherPanelLinks({ me }: { me: Me }): ReactElement | null {
  const panels = panelLinks(me)
  if (!panels.student && !panels.owner) return null
  return (
    <>
      <div role="separator" className="mx-3 my-2 h-px bg-bd" />
      {panels.student && (
        <Link to="/" activeOptions={{ exact: true }} className={sidebarItemClass}>
          <IconCalendarCheck size={20} />
          {t('nav.myCalendar')}
        </Link>
      )}
      {panels.owner && (
        <Link to="/platform" className={sidebarItemClass}>
          <IconBuilding size={20} />
          {t('nav.platform')}
        </Link>
      )}
    </>
  )
}

function GymMenuItems({ membership, onPick }: { membership: Membership; onPick: () => void }): ReactElement {
  const me = useAuthedMe()
  const navigate = useNavigate()
  const gyms = staffGyms(me)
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
  const canSwitch = staffGyms(me).length > 1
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
  const me = useAuthedMe()
  const navigate = useNavigate()
  const panels = panelLinks(me)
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
        {membership.role === 'admin' && (
          <>
            <MenuSeparator />
            <MenuItem
              icon={<IconBuilding size={20} />}
              onClick={() => {
                setOpen(false)
                void navigate({ to: '/admin/$slug/escuela', params: { slug: membership.gym.slug } })
              }}
            >
              {t('nav.school')}
            </MenuItem>
          </>
        )}
        {(panels.student || panels.owner) && <MenuSeparator />}
        {panels.student && (
          <MenuItem
            icon={<IconCalendarCheck size={20} />}
            onClick={() => {
              setOpen(false)
              void navigate({ to: '/' })
            }}
          >
            {t('nav.myCalendar')}
          </MenuItem>
        )}
        {panels.owner && (
          <MenuItem
            icon={<IconBuilding size={20} />}
            onClick={() => {
              setOpen(false)
              void navigate({ to: '/platform' })
            }}
          >
            {t('nav.platform')}
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem icon={<IconLogout size={20} />} tone="danger" disabled={logout.isPending} onClick={() => logout.mutate()}>
          {t('logout')}
        </MenuItem>
      </Menu>
    </>
  )
}
