import type { ButtonHTMLAttributes, ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx'

export type StatusTone = 'ok' | 'warn' | 'danger' | 'neutral'

const statusTones: Record<StatusTone, string> = {
  ok: 'bg-acs text-ac',
  warn: 'bg-wbg text-wtx',
  danger: 'bg-dbg text-dng',
  neutral: 'bg-sf2 text-tx2',
}

/** Status pill with a dot: "Activo", "En pausa", "Active", "Suspended". */
export function StatusPill({ tone, children, className }: { tone: StatusTone; children: ReactNode; className?: string }): ReactElement {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-[3px] text-xs font-semibold whitespace-nowrap',
        statusTones[tone],
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  )
}

/** Neutral tag: schedule names in tables ("Adultos · Verano"). */
export function Tag({ children, className }: { children: ReactNode; className?: string }): ReactElement {
  return (
    <span className={cx('inline-block rounded-[10px] bg-sf2 px-2.5 py-[3px] text-xs font-medium text-tx2', className)}>
      {children}
    </span>
  )
}

/** Count next to a tab label: accent when the tab is selected. */
export function CountTag({ children, active = false }: { children: ReactNode; active?: boolean }): ReactElement {
  return (
    <span className={cx('rounded-[10px] px-2 py-0.5 text-xs', active ? 'bg-acs text-ac' : 'bg-sf2 text-tx2')}>{children}</span>
  )
}

/** Red counter badge on a nav icon ("Turnos" with 2 bookings). Place it inside a `relative` box. */
export function CountBadge({ count, className }: { count: number; className?: string }): ReactElement | null {
  if (count <= 0) return null
  return (
    <span
      aria-hidden="true"
      className={cx(
        'absolute -top-[7px] -right-[11px] box-border h-[19px] min-w-[19px] rounded-[10px] bg-badge px-[5px] text-center text-[11px] leading-[19px] font-bold text-white tabular-nums shadow-[0_0_0_2px_var(--sf)]',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

/** Small color square of an activity. */
export function ColorDot({ color, size = 9, dim = false }: { color: string; size?: number; dim?: boolean }): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="shrink-0 rounded-[3px]"
      style={{ width: size, height: size, background: color, opacity: dim ? 0.4 : 1 }}
    />
  )
}

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  pressed: boolean
}

/** Filter chip: "Todos · 48", "Activos · 40", "En pausa · 8". */
export function Chip({ pressed, className, type = 'button', ...rest }: ChipProps): ReactElement {
  return (
    <button
      type={type}
      aria-pressed={pressed}
      className={cx(
        'h-9 shrink-0 rounded-[18px] px-3.5 text-[13px] font-semibold whitespace-nowrap',
        pressed ? 'border-0 bg-tx text-bg' : 'border border-bd bg-sf text-tx2',
        className,
      )}
      {...rest}
    />
  )
}
