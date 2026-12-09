// "Cuenta" menu (StudentMenu artboards): person, photo, language, "Tus escuelas", links to the admin
// panels and the platform (only for people who have those roles), logout.
import { useNavigate } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { useLogout } from '@/api/auth'
import { useChangeLocale } from '@/api/me'
import type { Me, Membership } from '@/api/types'
import type { Locale } from '@/i18n/core'
import { useLocale } from '@/i18n/locale'
import { useStudentT } from '@/i18n/student'
import { formatPhone } from '@/lib/phone'
import { membershipsWithRole, panelLinks } from '@/lib/session'
import { Avatar, GymTile, IconBuilding, IconCamera, IconClose, IconExit, IconGlobe, IconShieldCheck, Menu, MenuItem, MenuLabel, MenuRadioItem, MenuSeparator, Segmented } from '@/ui'
import { useBookingCounts } from './api'

export interface AccountMenuProps {
  open: boolean
  onClose: () => void
  me: Me
  membership: Membership
  photoBusy: boolean
  onPickPhoto: () => void
  onRemovePhoto: () => void
}

export function AccountMenu({ open, onClose, me, membership, photoBusy, onPickPhoto, onRemovePhoto }: AccountMenuProps): ReactElement | null {
  const t = useStudentT()
  const locale = useLocale()
  const changeLocale = useChangeLocale()
  const logout = useLogout()
  const navigate = useNavigate()
  const schools = membershipsWithRole(me, ['student'])
  const panels = panelLinks(me)
  const counts = useBookingCounts(schools, open)

  const subtitle = (m: Membership): string | undefined => {
    if (m.gym.status === 'suspended') return t('school.suspended')
    if (m.status === 'hold') return t('school.onHold')
    const n = counts.get(m.gym.slug)
    return n === undefined ? undefined : t('school.bookings', { n })
  }

  return (
    <Menu
      open={open}
      onClose={onClose}
      closeLabel={t('menu.close')}
      label={t('nav.account')}
      className="right-[max(16px,calc(50%_-_171px))] bottom-[max(102px,calc(env(safe-area-inset-bottom)_+_80px))] max-h-[calc(100dvh-120px)] w-[300px] max-w-[calc(100%-32px)] overflow-y-auto"
    >
      <div className="flex items-center gap-3 px-2.5 pt-2 pb-2.5">
        <Avatar name={membership.full_name} photoUrl={me.user.photo_url} size={44} tone="accent" />
        <div className="min-w-0">
          <div className="text-[15px] font-semibold">{membership.full_name}</div>
          <div className="truncate text-[13px] text-tx3 tabular-nums">{formatPhone(me.user.phone)}</div>
        </div>
      </div>
      <MenuItem icon={<IconCamera size={20} />} disabled={photoBusy} onClick={onPickPhoto}>
        {t('menu.photo')}
      </MenuItem>
      {me.user.photo_url && (
        <MenuItem icon={<IconClose size={20} />} disabled={photoBusy} onClick={onRemovePhoto}>
          {t('menu.photoRemove')}
        </MenuItem>
      )}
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
          subtitle={subtitle(m)}
          onClick={() => {
            onClose()
            if (m.id !== membership.id) void navigate({ to: '/g/$gymSlug', params: { gymSlug: m.gym.slug } })
          }}
        />
      ))}
      {(panels.staff.length > 0 || panels.owner) && (
        <>
          <MenuSeparator />
          <MenuLabel>{t('menu.manage')}</MenuLabel>
          {panels.staff.map((m) => (
            <MenuItem
              key={m.id}
              icon={<IconShieldCheck size={20} />}
              onClick={() => {
                onClose()
                void navigate({ to: '/admin/$slug/horarios', params: { slug: m.gym.slug } })
              }}
            >
              {t('menu.adminPanel', { gym: m.gym.name })}
            </MenuItem>
          ))}
          {panels.owner && (
            <MenuItem
              icon={<IconBuilding size={20} />}
              onClick={() => {
                onClose()
                void navigate({ to: '/platform' })
              }}
            >
              {t('menu.platform')}
            </MenuItem>
          )}
        </>
      )}
      <MenuSeparator />
      <MenuItem tone="danger" icon={<IconExit size={20} />} disabled={logout.isPending} onClick={() => logout.mutate()}>
        {t('menu.logout')}
      </MenuItem>
    </Menu>
  )
}
