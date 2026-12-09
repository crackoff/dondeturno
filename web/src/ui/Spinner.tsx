import type { ReactElement } from 'react'
import { cx } from '@/lib/cx'

export function Spinner({ size = 20, className }: { size?: number; className?: string }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cx('animate-spin motion-reduce:animate-none', className)}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

/** Centered spinner for route transitions and first loads. */
export function PendingScreen(): ReactElement {
  return (
    <div className="flex min-h-dvh items-center justify-center text-ac" role="status" aria-live="polite">
      <Spinner size={28} />
    </div>
  )
}
