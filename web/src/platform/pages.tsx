// Platform owner UI (lazy chunk, English only). Layout follows PlatformGyms; pages are placeholders for phase 2.
import { Link, Outlet } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { useLogout } from '@/api/auth'
import { useAuthedMe } from '@/api/me'
import { useDocumentLang } from '@/i18n/locale'
import { platformT as t } from '@/i18n/platform'
import { formatPhone } from '@/lib/phone'
import {
  AppIcon,
  AppShell,
  Avatar,
  Button,
  Card,
  EmptyState,
  IconBuilding,
  IconButton,
  IconLogout,
  IconPlus,
  IconShieldCheck,
  PageHeader,
  SidebarPerson,
  sidebarItemClass,
} from '@/ui'

export function PlatformLayout(): ReactElement {
  useDocumentLang('en')
  const me = useAuthedMe()
  const logout = useLogout()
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
        </>
      }
      sidebarFooter={
        <SidebarPerson
          avatar={<Avatar name="DondeTurno" size={36} />}
          name={t('owner')}
          sub={formatPhone(me.user.phone)}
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

export function GymsPage(): ReactElement {
  return (
    <>
      <PageHeader
        title={t('gyms.title')}
        description={t('gyms.intro')}
        actions={<Button icon={<IconPlus size={18} />}>{t('gyms.new')}</Button>}
        mobileAction={<Button icon={<IconPlus size={18} />}>{t('gyms.new')}</Button>}
      />
      <Card>
        <EmptyState>{t('placeholder.text')}</EmptyState>
      </Card>
    </>
  )
}

export function AdminsPage(): ReactElement {
  return (
    <>
      <PageHeader title={t('admins.title')} description={t('admins.intro')} />
      <Card>
        <EmptyState>{t('placeholder.text')}</EmptyState>
      </Card>
    </>
  )
}
