import type { HTMLAttributes, ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx'

/** Surface card: radius 16, surface background, 1px border (lists, tables, class rows). */
export function Card({ className, ...rest }: HTMLAttributes<HTMLElement>): ReactElement {
  return <section className={cx('rounded-2xl border border-bd bg-sf', className)} {...rest} />
}

/** Side panel of the admin pages ("Editar clase", "Nuevo estudiante"): card with 18/20/20 padding and 16px gaps. */
export function Panel({
  title,
  actions,
  className,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLElement>, 'title'> & { title?: ReactNode; actions?: ReactNode }): ReactElement {
  return (
    <aside
      className={cx('box-border flex flex-col gap-4 rounded-2xl border border-bd bg-sf px-5 pt-[18px] pb-5', className)}
      {...rest}
    >
      {(title || actions) && (
        <div className="flex items-center gap-2.5">
          {title && <h2 className="m-0 min-w-0 flex-1 text-lg font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </aside>
  )
}

export type GlassCardRadius = 'header' | 'nav' | 'menu'

/**
 * Liquid-glass surface (translucent, blurred, hairline border, soft shadow).
 * header: student top bar (radius 26). nav: bottom bars (radius 32). menu: popovers (radius 24).
 */
export function GlassCard({
  radius = 'header',
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { radius?: GlassCardRadius }): ReactElement {
  return (
    <div
      className={cx(
        radius === 'menu' ? 'glass-menu rounded-3xl' : 'glass',
        radius === 'header' && 'rounded-[26px] shadow-[0_12px_32px_rgba(0,0,0,0.12),0_2px_6px_rgba(0,0,0,0.05)]',
        radius === 'nav' && 'rounded-[32px] shadow-[0_12px_32px_rgba(0,0,0,0.16),0_2px_6px_rgba(0,0,0,0.06)]',
        className,
      )}
      {...rest}
    />
  )
}
