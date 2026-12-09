// Building blocks shared by the admin pages.
import { useParams } from '@tanstack/react-router'
import type { ReactElement, ReactNode } from 'react'
import { useAuthedMe } from '@/api/me'
import type { Membership } from '@/api/types'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { findStaffMembership } from '@/lib/session'
import { Alert, Button, Dialog, IconButton, IconClose, Spinner } from '@/ui'
import type { AdminErrorInfo } from './lib/errors'
import { useIsDesktop } from './lib/useMediaQuery'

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

export function roleLabel(m: Pick<Membership, 'role'>, short = false): string {
  if (m.role === 'admin') return t(short ? 'role.adminShort' : 'role.admin')
  return t(short ? 'role.teacherShort' : 'role.teacher')
}

/** Main area + side panel, wrapping like the artboards (panel goes below when there is no room). */
export function SplitLayout({ main, side }: { main: ReactNode; side?: ReactNode }): ReactElement {
  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="min-w-0 flex-[999_1_600px]">{main}</div>
      {side}
    </div>
  )
}

export interface SidePanelProps {
  open: boolean
  onClose: () => void
  title: string
  /** Small line under the title (activity · day). */
  subtitle?: ReactNode
  /** Accessible name of the panel. */
  label?: string
  children: ReactNode
  footer?: ReactNode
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
 * Create/edit form as a popup: a centered modal on desktop, a bottom sheet on phones.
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

/**
 * Edit/create form: a side panel next to the list on desktop (as in the artboards),
 * a bottom sheet on phones.
 */
export function SidePanel({ open, onClose, title, subtitle, label, children, footer }: SidePanelProps): ReactElement | null {
  const desktop = useIsDesktop()
  if (!open) return null
  if (!desktop) {
    return (
      <FormDialog onClose={onClose} title={title} subtitle={subtitle} footer={footer}>
        {children}
      </FormDialog>
    )
  }
  return (
    <aside
      aria-label={label ?? title}
      className="box-border flex flex-[1_1_320px] flex-col gap-4 rounded-2xl border border-bd bg-sf px-5 pt-[18px] pb-5 md:sticky md:top-7"
    >
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-lg font-semibold">{title}</h2>
          {subtitle && <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-tx3">{subtitle}</div>}
        </div>
        <IconButton label={t('close')} onClick={onClose} className="-my-2 -mr-2">
          <IconClose size={18} />
        </IconButton>
      </div>
      {children}
      {footer && <div className="flex gap-2.5 pt-1">{footer}</div>}
    </aside>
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
