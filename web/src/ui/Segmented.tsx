import type { ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  /** `lang` attribute of the label (language switch). */
  lang?: string
}

export interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  /**
   * accent: bordered pill, selected in teal (Idioma: Español / English).
   * surface: gray track, selected on a white card (Repetición: Cada semana / Una sola vez).
   */
  variant?: 'accent' | 'surface'
  className?: string
}

export function Segmented<T extends string>({ options, value, onChange, label, variant = 'surface', className }: SegmentedProps<T>): ReactElement {
  const accent = variant === 'accent'
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx(
        'flex',
        accent ? 'gap-0.5 rounded-[14px] border border-bd p-[3px]' : 'gap-1 rounded-xl bg-sf2 p-1',
        className,
      )}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            lang={o.lang}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex items-center justify-center gap-1.5 border-0',
              accent
                ? cx('h-[38px] rounded-[11px] px-3 text-[13px]', on ? 'bg-ac font-semibold text-acfg' : 'bg-transparent font-medium text-tx2')
                : cx(
                    'h-10 flex-1 rounded-[9px] text-sm font-semibold',
                    on ? 'bg-sf text-tx shadow-[0_1px_3px_rgba(0,0,0,0.14)]' : 'bg-transparent text-tx2',
                  ),
            )}
          >
            {o.icon}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
