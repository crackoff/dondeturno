import { useEffect, useId, useRef, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '@/lib/cx'
import { IconButton } from './Button'
import { IconClose } from './icons'

interface OverlayProps {
  open: boolean
  onClose: () => void
  /** Accessible name of the scrim button that closes it ("Cerrar menú"). */
  closeLabel: string
  children: ReactNode
  /** Classes of the positioned panel container. */
  className?: string
  role?: 'dialog' | 'menu'
  labelledBy?: string
  label?: string
}

/**
 * Scrim + positioned panel in a portal. Escape and a tap on the scrim close it; focus moves into the
 * panel and returns to the opener on close; the page behind does not scroll.
 */
export function Overlay({ open, onClose, closeLabel, children, className, role = 'dialog', labelledBy, label }: OverlayProps): ReactElement | null {
  const panel = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const first = panel.current?.querySelector<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    ;(first ?? panel.current)?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      opener?.focus()
    }
  }, [open])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className="absolute inset-0 border-0 bg-scrim p-0"
        style={{ cursor: 'default' }}
        tabIndex={-1}
      />
      <div
        ref={panel}
        role={role}
        aria-modal={role === 'dialog' ? true : undefined}
        aria-labelledby={labelledBy}
        aria-label={label}
        tabIndex={-1}
        className={cx('absolute outline-none', className)}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  /** Accessible name of the close button ("Cerrar" / "Close"). */
  closeLabel: string
  children?: ReactNode
  /** Buttons row at the bottom. */
  footer?: ReactNode
  /** dialog: centered card. sheet: bottom sheet on phones, centered card from md up. */
  variant?: 'dialog' | 'sheet'
}

/** Modal dialog / bottom sheet with the glass-menu look. */
export function Dialog({ open, onClose, title, closeLabel, children, footer, variant = 'dialog' }: DialogProps): ReactElement | null {
  const titleId = useId()
  const sheet = variant === 'sheet'
  return (
    <Overlay
      open={open}
      onClose={onClose}
      closeLabel={closeLabel}
      labelledBy={titleId}
      className={cx(
        'glass-menu box-border flex max-h-[calc(100dvh-32px)] flex-col gap-4 overflow-y-auto p-5',
        sheet
          ? 'inset-x-0 bottom-0 rounded-t-3xl pb-[max(20px,env(safe-area-inset-bottom))] md:inset-x-auto md:bottom-auto md:top-1/2 md:left-1/2 md:w-[440px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl'
          : 'top-1/2 left-1/2 w-[min(440px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-3xl',
      )}
    >
      <div className="flex items-center gap-2.5">
        <h2 id={titleId} className="m-0 min-w-0 flex-1 text-lg font-semibold">
          {title}
        </h2>
        <IconButton label={closeLabel} onClick={onClose} className="-my-2 -mr-2">
          <IconClose size={18} />
        </IconButton>
      </div>
      {children}
      {footer && <div className="flex gap-2.5 pt-1">{footer}</div>}
    </Overlay>
  )
}
