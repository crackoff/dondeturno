import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { Spinner } from './Spinner'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'danger-ghost'
/** custom: no size classes; pass height, radius and font size in `className`. */
export type ButtonSize = 'sm' | 'md' | 'lg' | 'custom'

const variants: Record<ButtonVariant, string> = {
  // Teal filled: "Enviarme el link", "Guardar cambios", "Anotarme".
  primary: 'border-0 bg-ac text-acfg disabled:opacity-60',
  // Surface with border: "Nuevo horario", "Editar clase".
  secondary: 'border border-bd bg-sf text-tx disabled:text-tx3',
  // Transparent with border: "Cancelar", disabled "Reenviar en 0:45".
  outline: 'border border-bd bg-transparent text-tx disabled:text-tx3',
  // Text only in accent: "Cambiar número".
  ghost: 'border-0 bg-transparent text-ac disabled:text-tx3',
  // Destructive with border: "Eliminar", "Cancelar esta fecha".
  danger: 'border border-bd bg-transparent text-dng disabled:opacity-60',
  // Destructive text: "Cancelar solo la clase del …".
  'danger-ghost': 'border-0 bg-transparent text-dng disabled:opacity-60',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 rounded-[10px] text-[13px]',
  md: 'h-11 px-4 rounded-xl text-sm',
  lg: 'h-[54px] px-5 rounded-[14px] text-base',
  custom: 'px-4',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Full width. */
  block?: boolean
  /** Shows a spinner and disables the button. */
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', block, loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap select-none',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner size={size === 'lg' ? 20 : 16} /> : icon}
      {children}
    </button>
  )
})

export type IconButtonVariant = 'ghost' | 'outline' | 'primary'

const iconVariants: Record<IconButtonVariant, string> = {
  ghost: 'border-0 bg-transparent text-tx3 hover:bg-sf2',
  outline: 'border border-bd bg-sf text-tx2',
  primary: 'border-0 bg-ac text-acfg',
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name (the button shows only an icon). */
  label: string
  variant?: IconButtonVariant
  size?: 36 | 40 | 44
  children: ReactNode
}

/** Square icon button: close (×), week arrows, "+" on admin mobile, logout. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = 'ghost', size = 44, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex shrink-0 items-center justify-center',
        size === 44 ? 'size-11' : size === 40 ? 'size-10' : 'size-9',
        variant === 'primary' ? 'rounded-[14px]' : size === 36 ? 'rounded-[10px]' : 'rounded-xl',
        iconVariants[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
})
