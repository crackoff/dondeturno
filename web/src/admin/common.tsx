// Building blocks shared by the admin pages.
import { useParams } from '@tanstack/react-router'
import type { ReactElement, ReactNode } from 'react'
import { useAuthedMe } from '@/api/me'
import type { Membership } from '@/api/types'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { findStaffMembership } from '@/lib/session'
import { Alert, Button, Dialog, Spinner } from '@/ui'
import type { PaletteKey } from '@/ui/ColorSwatches'
import type { AdminErrorInfo } from './lib/errors'

/** Staff membership of the gym in the URL (the route guard already checked it exists). */
export function useAdminMembership(): Membership | undefined {
  const me = useAuthedMe()
  const { slug } = useParams({ strict: false })
  return slug ? findStaffMembership(me, slug) : undefined
}

export interface AdminContext {
  membership: Membership
  slug: string
  tz: string
  isAdmin: boolean
}

/** Inside admin pages (the layout renders them only with a membership). */
export function useAdmin(): AdminContext {
  const membership = useAdminMembership()
  if (!membership) throw new Error('useAdmin() used outside the admin layout')
  return {
    membership,
    slug: membership.gym.slug,
    tz: membership.gym.timezone,
    isAdmin: membership.role === 'admin',
  }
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

/** Accessible name of a palette swatch. */
export function colorLabel(key: PaletteKey): string {
  return COLOR_NAMES[key]
}

export function roleLabel(m: Pick<Membership, 'role'>, short = false): string {
  if (m.role === 'admin') return t(short ? 'role.adminShort' : 'role.admin')
  return t(short ? 'role.teacherShort' : 'role.teacher')
}

export interface FormDialogProps {
  onClose: () => void
  title: string
  /** Small line under the title (activity · day). */
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
}

/**
 * Every create/edit form of the admin is this popup: a centered modal on desktop, a bottom sheet on phones.
 * Focus stays inside; Escape, the close button or a tap outside close it.
 */
export function FormDialog({ onClose, title, subtitle, children, footer }: FormDialogProps): ReactElement {
  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      closeLabel={t('close')}
      title={
        <>
          {title}
          {subtitle && <span className="mt-0.5 flex items-center gap-1.5 font-sans text-[13px] font-normal text-tx3">{subtitle}</span>}
        </>
      }
      footer={footer}
    >
      {children}
    </Dialog>
  )
}

/** Loading / error placeholder inside a card. */
export function LoadState({ error, onRetry, className }: { error?: unknown; onRetry?: () => void; className?: string }): ReactElement {
  return (
    <div className={cx('flex flex-col items-center gap-3 px-4 py-14 text-center text-sm text-tx3', className)} role="status">
      {error ? (
        <>
          <span>{t('loadError')}</span>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t('retry')}
            </Button>
          )}
        </>
      ) : (
        <Spinner size={24} className="text-ac" />
      )}
    </div>
  )
}

/** Form error box with optional detail lines. */
export function ErrorBox({ info }: { info: AdminErrorInfo | null }): ReactElement | null {
  if (!info) return null
  return (
    <Alert tone="danger">
      {info.message}
      {info.items.length > 0 && (
        <ul className="m-0 mt-1 list-disc pl-4">
          {info.items.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
      )}
    </Alert>
  )
}

/** Field error under an input. */
export function FieldError({ id, children }: { id?: string; children?: ReactNode }): ReactElement | null {
  if (!children) return null
  return (
    <span id={id} className="mt-1.5 block text-xs leading-[1.4] font-medium text-dng">
      {children}
    </span>
  )
}

/** Table header row / body row grid for the admin lists. */
export function gridStyle(columns: string): { gridTemplateColumns: string } {
  return { gridTemplateColumns: columns }
}

/** Accent-insensitive "contains" for client-side search. */
export function matches(text: string, query: string): boolean {
  const norm = (s: string): string => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase()
  return norm(text).includes(norm(query.trim()))
}
