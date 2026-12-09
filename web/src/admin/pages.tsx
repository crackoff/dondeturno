// Admin panel (lazy chunk). Layout follows AdminSchedule/AdminStudents (desktop sidebar) and
// AdminMobile* (phones: header + glass bottom nav). Pages are placeholders for phase 2.
import { Link, Outlet, useNavigate, useParams } from '@tanstack/react-router'
import { useState, type ReactElement, type ReactNode } from 'react'
import { useLogout } from '@/api/auth'
import { useAuthedMe } from '@/api/me'
import type { Membership } from '@/api/types'
import { GymSuspended, NotFoundScreen } from '@/app/screens'
import { adminT as t } from '@/i18n/admin'
import { useDocumentLang } from '@/i18n/locale'
import { formatPhone } from '@/lib/phone'
import { findStaffMembership, membershipsWithRole } from '@/lib/session'
import {
  AppShell,
  Avatar,
  Button,
  Card,
  EmptyState,
  GlassNav,
  GlassNavItemContent,
  glassNavItemClass,
  GymTile,
  IconButton,
  IconCalendar,
  IconChevronsUpDown,
  IconLayers,
  IconLogout,
  IconPlus,
  IconUsers,
  Menu,
  MenuLabel,
  MenuRadioItem,
  PageHeader,
  SidebarPerson,
  sidebarItemClass,
} from '@/ui'

/** Staff membership of the gym in the URL (the route guard already checked it exists). */
export function useAdminMembership(): Membership | undefined {
  const me = useAuthedMe()
  const { slug } = useParams({ strict: false })
  return slug ? findStaffMembership(me, slug) : undefined
}

export function AdminLayout(): ReactElement {
  useDocumentLang('es')
  const me = useAuthedMe()
  const membership = useAdminMembership()
  const logout = useLogout()
  if (!membership) return <NotFoundScreen />
  if (membership.gym.status === 'suspended') return <GymSuspended membership={membership} locale="es" />
  const slug = membership.gym.slug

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
        <GlassNav label={t('nav.aria')}>
          <Link to="/admin/$slug/horarios" params={{ slug }} className={glassNavItemClass}>
            <GlassNavItemContent icon={<IconCalendar size={22} />} label={t('nav.schedule')} />
          </Link>
          <Link to="/admin/$slug/actividades" params={{ slug }} className={glassNavItemClass}>
            <GlassNavItemContent icon={<IconLayers size={22} />} label={t('nav.activities')} />
          </Link>
          <Link to="/admin/$slug/estudiantes" params={{ slug }} className={glassNavItemClass}>
            <GlassNavItemContent icon={<IconUsers size={22} />} label={t('nav.students')} />
          </Link>
        </GlassNav>
      }
    >
      <Outlet />
    </AppShell>
  )
}

function roleLabel(m: Membership, short = false): string {
  if (m.role === 'admin') return t(short ? 'role.adminShort' : 'role.admin')
  return t(short ? 'role.teacherShort' : 'role.teacher')
}

/** Sidebar gym button; opens a menu when the person is staff in more than one gym. */
function GymSwitcher({ membership }: { membership: Membership }): ReactElement {
  const me = useAuthedMe()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const gyms = membershipsWithRole(me, ['admin', 'teacher']).filter(
    (m, i, all) => all.findIndex((x) => x.gym.id === m.gym.id) === i,
  )
  const canSwitch = gyms.length > 1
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
        <MenuLabel>{t('gym.switchTitle')}</MenuLabel>
        {gyms.map((m) => (
          <MenuRadioItem
            key={m.id}
            checked={m.gym.id === membership.gym.id}
            leading={<GymTile name={m.gym.name} color={m.gym.color} logoUrl={m.gym.logo_url} size={32} />}
            title={m.gym.name}
            subtitle={roleLabel(m)}
            onClick={() => {
              setOpen(false)
              void navigate({ to: '/admin/$slug/horarios', params: { slug: m.gym.slug } })
            }}
          />
        ))}
      </Menu>
    </>
  )
}

function AdminPage({
  title,
  intro,
  action,
  mobileActionLabel,
}: {
  title: string
  intro: string
  action: ReactNode
  mobileActionLabel: string
}): ReactElement {
  const membership = useAdminMembership()
  return (
    <>
      <PageHeader
        title={title}
        description={intro}
        eyebrow={membership ? `${membership.gym.name} · ${roleLabel(membership, true)}` : undefined}
        actions={action}
        mobileAction={
          <IconButton label={mobileActionLabel} variant="primary">
            <IconPlus size={22} />
          </IconButton>
        }
      />
      <Card>
        <EmptyState>{t('placeholder.text')}</EmptyState>
      </Card>
    </>
  )
}

export function SchedulePage(): ReactElement {
  return (
    <AdminPage
      title={t('schedule.title')}
      intro={t('schedule.intro')}
      mobileActionLabel={t('schedule.addClass')}
      action={
        <>
          <Button variant="secondary" icon={<IconPlus size={18} strokeWidth={2} />}>
            {t('schedule.new')}
          </Button>
          <Button icon={<IconPlus size={18} />}>{t('schedule.addClass')}</Button>
        </>
      }
    />
  )
}

export function ActivitiesPage(): ReactElement {
  return (
    <AdminPage
      title={t('activities.title')}
      intro={t('activities.intro')}
      mobileActionLabel={t('activities.new')}
      action={<Button icon={<IconPlus size={18} />}>{t('activities.new')}</Button>}
    />
  )
}

export function StudentsPage(): ReactElement {
  return (
    <AdminPage
      title={t('students.title')}
      intro={t('students.intro')}
      mobileActionLabel={t('students.add')}
      action={<Button icon={<IconPlus size={18} />}>{t('students.add')}</Button>}
    />
  )
}
