import { useSyncExternalStore, type ReactElement } from 'react'
import { cx } from '@/lib/cx'
import { IconAlert, IconCheck } from './icons'

export type ToastTone = 'default' | 'success' | 'danger'

interface ToastItem {
  id: number
  message: string
  tone: ToastTone
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

export function dismissToast(id: number): void {
  items = items.filter((t) => t.id !== id)
  emit()
}

/**
 * Shows a short message at the bottom (above the mobile nav). Works anywhere, also in mutation callbacks:
 *   toast('Te mandamos un link nuevo.')
 *   toast(apiErrorText(err, locale), { tone: 'danger' })
 */
export function toast(message: string, opts: { tone?: ToastTone; duration?: number } = {}): number {
  const id = nextId++
  items = [...items.slice(-2), { id, message, tone: opts.tone ?? 'default' }]
  emit()
  setTimeout(() => dismissToast(id), opts.duration ?? 4000)
  return id
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getItems = (): ToastItem[] => items

/** Rendered once by the root layout. */
export function ToastViewport(): ReactElement {
  const list = useSyncExternalStore(subscribe, getItems, getItems)
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[104px] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"
    >
      {list.map((t) => (
        <div
          key={t.id}
          className={cx(
            'pointer-events-auto flex max-w-[420px] items-center gap-2.5 rounded-2xl px-4 py-3 text-sm leading-[1.4] font-medium shadow-[0_12px_32px_rgba(0,0,0,0.2)]',
            t.tone === 'danger' ? 'bg-dbg text-dng' : 'bg-tx text-bg',
          )}
          onClick={() => dismissToast(t.id)}
        >
          {t.tone === 'success' && <IconCheck size={18} className="shrink-0" />}
          {t.tone === 'danger' && <IconAlert size={18} className="shrink-0" />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  )
}
