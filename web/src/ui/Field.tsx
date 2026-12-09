import {
  forwardRef,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cx } from '@/lib/cx'
import { IconChevronDown, IconSearch } from './icons'

/** Field label (`.lbl`: 13px, semibold, tx2). */
export function Label({ className, ...rest }: LabelHTMLAttributes<HTMLLabelElement>): ReactElement {
  return <label className={cx('lbl', className)} {...rest} />
}

/** Text input (`.fld`: 44px, radius 12, surface, border). `invalid` paints the red border. */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} className={cx('fld', className)} aria-invalid={invalid || undefined} {...rest} />
  },
)

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cx('fld h-auto min-h-24 py-2.5', className)} {...rest} />
  },
)

/** Native select with the design's chevron. Optional color dot on the left (activity pickers). */
export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { dotColor?: string; wrapperClassName?: string }
>(function Select({ className, dotColor, wrapperClassName, children, ...rest }, ref) {
  return (
    <div className={cx('relative', wrapperClassName)}>
      {dotColor && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[18px] left-[13px] size-[9px] rounded-[3px]"
          style={{ background: dotColor }}
        />
      )}
      <select ref={ref} className={cx('fld pr-9', dotColor && 'pl-8', className)} {...rest}>
        {children}
      </select>
      <IconChevronDown size={16} className="pointer-events-none absolute top-3.5 right-3 text-tx3" />
    </div>
  )
})

/** Search box with the magnifier and a visually hidden label. */
export const SearchInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> & { label: string; size?: 'md' | 'lg'; wrapperClassName?: string }
>(function SearchInput({ label, size = 'md', id, className, wrapperClassName, ...rest }, ref) {
  const lg = size === 'lg'
  return (
    <div className={cx('relative', wrapperClassName)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <IconSearch
        size={lg ? 18 : 16}
        className={cx('pointer-events-none absolute text-tx3', lg ? 'top-[15px] left-3.5' : 'top-3.5 left-3')}
      />
      <input
        ref={ref}
        id={id}
        type="search"
        className={cx('fld', lg ? 'h-12 rounded-[14px] pl-[42px] text-[15px]' : 'pl-9', className)}
        {...rest}
      />
    </div>
  )
})

/** Checkbox row as in "Horarios que puede ver". */
export function CheckboxRow({
  children,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { children: ReactNode }): ReactElement {
  return (
    <label className={cx('flex min-h-11 cursor-pointer items-center gap-2.5 px-3 text-sm', className)}>
      <input type="checkbox" className="m-0 size-[18px] accent-ac" {...rest} />
      {children}
    </label>
  )
}

/** Small help text under a field. */
export function FieldHint({ children, id }: { children: ReactNode; id?: string }): ReactElement {
  return (
    <span id={id} className="mt-1.5 block text-xs leading-[1.4] text-tx3">
      {children}
    </span>
  )
}
