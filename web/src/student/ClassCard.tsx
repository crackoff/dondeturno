// Class row of the student calendar (Main artboard): times, activity color and name, meta line, action button.
import type { ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { ColorDot, IconCheck, IconLock } from '@/ui'
import type { ClassButtonState } from './booking'

export interface ClassRowProps {
  from: string
  to: string
  color: string
  name: string
  meta: ReactNode
  /** Overlapping class: name in a lighter color, faded dot. */
  dim?: boolean
  action?: ReactNode
}

export function ClassRow({ from, to, color, name, meta, dim = false, action }: ClassRowProps): ReactElement {
  return (
    <article className="flex items-center gap-3 rounded-2xl border border-bd bg-sf py-3 pr-3 pl-3.5">
      <div className="w-[46px] shrink-0 tabular-nums">
        <div className="text-[15px] font-semibold">{from}</div>
        <div className="text-[13px] text-tx3">{to}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-[7px]">
          <ColorDot color={color} dim={dim} />
          <span className={cx('text-[15px] leading-[1.25] font-semibold', dim ? 'text-tx2' : 'text-tx')}>{name}</span>
        </div>
        <div className="mt-[3px] text-[13px] text-tx3">{meta}</div>
      </div>
      {action}
    </article>
  )
}

export interface ClassButtonProps {
  state: ClassButtonState
  labels: { book: string; booked: string; full: string }
  /** Accessible name when the visible label is not enough (booked, clash, hold, closed). */
  ariaLabel?: string
  busy?: boolean
  onBook?: () => void
  onCancel?: () => void
}

const base = 'flex h-11 min-w-[104px] shrink-0 items-center justify-center rounded-xl text-sm font-semibold'

export function ClassButton({ state, labels, ariaLabel, busy = false, onBook, onCancel }: ClassButtonProps): ReactElement {
  switch (state) {
    case 'open':
      return (
        <button type="button" aria-label={ariaLabel} disabled={busy} aria-busy={busy || undefined} onClick={onBook} className={cx(base, 'border-0 bg-ac px-3.5 text-acfg')}>
          {labels.book}
        </button>
      )
    case 'booked':
    case 'bookedPast':
      return (
        <button
          type="button"
          aria-label={ariaLabel}
          disabled={busy || state === 'bookedPast'}
          aria-busy={busy || undefined}
          onClick={onCancel}
          className={cx(base, 'gap-[5px] border-0 bg-acs px-3 text-ac')}
        >
          <IconCheck size={16} strokeWidth={2.4} />
          {labels.booked}
        </button>
      )
    case 'full':
      return (
        <button type="button" disabled className={cx(base, 'border border-bd bg-transparent px-3.5 text-tx3')}>
          {labels.full}
        </button>
      )
    case 'hold':
      return (
        <button type="button" disabled aria-label={ariaLabel} className={cx(base, 'gap-1.5 border-0 bg-sf2 px-3 text-tx3')}>
          <IconLock size={15} />
          {labels.book}
        </button>
      )
    case 'clash':
    case 'closed':
      return (
        <button type="button" disabled aria-label={ariaLabel} className={cx(base, 'border-0 bg-sf2 px-3.5 text-tx3')}>
          {labels.book}
        </button>
      )
  }
}
