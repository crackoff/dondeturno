import type { ButtonHTMLAttributes, ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { IconCheck } from './icons'
import { Overlay } from './Overlay'

export interface MenuProps {
  open: boolean
  onClose: () => void
  closeLabel: string
  label: string
  /** Position of the panel, e.g. the student account menu: "right-4 bottom-[102px] w-[300px]". */
  className?: string
  children: ReactNode
}

/** Popover menu with scrim (student "Cuenta" menu, gym switcher). */
export function Menu({ open, onClose, closeLabel, label, className, children }: MenuProps): ReactElement | null {
  return (
    <Overlay
      open={open}
      onClose={onClose}
      closeLabel={closeLabel}
      role="menu"
      label={label}
      className={cx('glass-menu box-border rounded-3xl p-2', className)}
    >
      {children}
    </Overlay>
  )
}

export interface MenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: ReactNode
  tone?: 'default' | 'danger'
}

export function MenuItem({ icon, tone = 'default', className, children, type = 'button', ...rest }: MenuItemProps): ReactElement {
  return (
    <button
      type={type}
      role="menuitem"
      className={cx(
        'flex h-11 w-full items-center gap-3 rounded-[14px] border-0 bg-transparent px-2.5 text-left text-sm hover:bg-sf2',
        tone === 'danger' ? 'font-semibold text-dng' : 'font-medium text-tx',
        className,
      )}
      {...rest}
    >
      {icon && <span className={cx('flex', tone === 'default' && 'text-tx2')}>{icon}</span>}
      {children}
    </button>
  )
}

export interface MenuRadioItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  checked: boolean
  leading?: ReactNode
  title: string
  subtitle?: string
}

/** Choice row with a check mark ("Tus escuelas"). */
export function MenuRadioItem({ checked, leading, title, subtitle, className, type = 'button', ...rest }: MenuRadioItemProps): ReactElement {
  return (
    <button
      type={type}
      role="menuitemradio"
      aria-checked={checked}
      className={cx(
        'flex min-h-[52px] w-full items-center gap-3 rounded-[14px] border-0 px-2.5 py-1.5 text-left text-tx',
        checked ? 'bg-glassac' : 'bg-transparent hover:bg-sf2',
        className,
      )}
      {...rest}
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        {subtitle && <span className="mt-px block text-xs text-tx3">{subtitle}</span>}
      </span>
      {checked && <IconCheck size={20} className="shrink-0 text-ac" />}
    </button>
  )
}

export function MenuSeparator(): ReactElement {
  return <div role="separator" className="mx-2.5 my-1.5 h-px bg-bd" />
}

export function MenuLabel({ children }: { children: ReactNode }): ReactElement {
  return <div className="px-2.5 pt-1.5 pb-1 text-xs font-semibold text-tx3">{children}</div>
}
