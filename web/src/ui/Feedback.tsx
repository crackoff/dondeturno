import type { ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { IconAlert, IconPause } from './icons'

export interface AlertProps {
  /** danger: red box (form errors). warn: amber banner (account on hold). */
  tone: 'danger' | 'warn'
  title?: ReactNode
  children?: ReactNode
  id?: string
  /** alert for errors that appear after an action; status for standing notices. */
  role?: 'alert' | 'status'
  icon?: ReactNode
  className?: string
}

export function Alert({ tone, title, children, id, role, icon, className }: AlertProps): ReactElement {
  const danger = tone === 'danger'
  return (
    <div
      id={id}
      role={role ?? (danger ? 'alert' : 'status')}
      className={cx(
        'flex items-start',
        danger
          ? 'gap-2 rounded-xl bg-dbg px-3 py-2.5 text-sm leading-[1.4] text-dng'
          : 'gap-2.5 rounded-[14px] border border-wbd bg-wbg px-3.5 py-3 text-[13px] leading-[1.45] text-wtx',
        className,
      )}
    >
      <span className="mt-px flex shrink-0">{icon ?? (danger ? <IconAlert size={18} /> : <IconPause size={20} />)}</span>
      <span>
        {title && <span className={cx('block font-semibold', !danger && 'mb-0.5 text-sm')}>{title}</span>}
        {children}
      </span>
    </div>
  )
}

export interface EmptyStateProps {
  title?: ReactNode
  children?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  className?: string
}

/** Centered gray message ("Todavía no tenés turnos reservados."). */
export function EmptyState({ title, children, icon, action, className }: EmptyStateProps): ReactElement {
  return (
    <div className={cx('flex flex-col items-center gap-3 px-3 py-14 text-center text-sm leading-normal text-tx3', className)}>
      {icon && <span className="flex text-tx3">{icon}</span>}
      <div>
        {title && <div className="mb-1 text-[15px] font-semibold text-tx2">{title}</div>}
        {children}
      </div>
      {action}
    </div>
  )
}

export interface MessageScreenProps {
  /** Icon inside the 72px round badge. */
  icon?: ReactNode
  /** Free artwork instead of the badge (e.g. the app icon). */
  art?: ReactNode
  /** Color of the round icon badge. */
  tone?: 'accent' | 'warn' | 'danger'
  title: ReactNode
  children?: ReactNode
  actions?: ReactNode
  footer?: ReactNode
  /** role="status" for results the screen reader should announce. */
  live?: boolean
}

const badgeTones = {
  accent: 'bg-acs text-ac',
  warn: 'bg-wbg text-wtx',
  danger: 'bg-dbg text-dng',
} as const

/**
 * Full-screen centered message in the sign-in layout (390px column): "Revisá tus SMS", link expired,
 * gym suspended, page not found.
 */
export function MessageScreen({ icon, art, tone = 'accent', title, children, actions, footer, live }: MessageScreenProps): ReactElement {
  return (
    <AuthLayout footer={footer}>
      <div role={live ? 'status' : undefined} className="flex flex-col items-center gap-[18px] text-center">
        {art}
        {icon && (
          <span aria-hidden="true" className={cx('flex size-[72px] items-center justify-center rounded-full', badgeTones[tone])}>
            {icon}
          </span>
        )}
        <div>
          <h1 className="m-0 mb-2 text-[26px] leading-[1.2] font-bold">{title}</h1>
          {children && <div className="m-0 text-[15px] leading-normal text-tx2">{children}</div>}
        </div>
        {actions && <div className="mt-2 flex w-full flex-col gap-2">{actions}</div>}
      </div>
    </AuthLayout>
  )
}

/** Phone-width centered column of the sign-in screens: content centered vertically, footer at the bottom. */
export function AuthLayout({ children, footer }: { children: ReactNode; footer?: ReactNode }): ReactElement {
  return (
    <div className="mx-auto box-border flex min-h-dvh w-full max-w-[390px] flex-col px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[max(28px,env(safe-area-inset-bottom))]">
      <div className="flex flex-1 flex-col justify-center gap-7">{children}</div>
      {footer}
    </div>
  )
}
