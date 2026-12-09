import type { ReactElement } from 'react'
import { cx } from '@/lib/cx'

export interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Accessible name ("Pausar a Ana Torres"). */
  label: string
  /** md: desktop tables (42×26). lg: phones (46×28). */
  size?: 'md' | 'lg'
  disabled?: boolean
}

/** Toggle with a 44px hit area. On = amber ("En pausa"), off = gray. */
export function Switch({ checked, onChange, label, size = 'md', disabled }: SwitchProps): ReactElement {
  const lg = size === 'lg'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-14 shrink-0 items-center justify-center border-0 bg-transparent p-0 disabled:opacity-50"
    >
      <span
        className={cx(
          'box-border flex p-[3px] transition-colors',
          lg ? 'h-7 w-[46px] rounded-[14px]' : 'h-[26px] w-[42px] rounded-[13px]',
          checked ? 'justify-end bg-wsw' : 'justify-start bg-sw',
        )}
      >
        <span className={cx('rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)]', lg ? 'size-[22px]' : 'size-5')} />
      </span>
    </button>
  )
}
