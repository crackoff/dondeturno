// Desktop week grid (AdminSchedule artboard): days across, 15-minute rows down, overlapping classes in lanes.
// Like a calendar app, the half-hour slot under the pointer is highlighted with its time, and a click on an
// empty slot creates a class there. Keyboard: each day column is one tab stop; arrows move the slot
// (up/down) or the day (left/right), Enter creates.
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { IconPlus } from '@/ui'
import type { AdminSession } from '../api'
import { dayNumber, minutesToTime, weekdayOf, weekdayShort, type IsoDate } from '../lib/dates'
import { moveSlot, ROW_PX, slotAt, slotPlacement, type WeekGridLayout } from '../lib/weekGrid'

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

export function dayName(weekday: number): string {
  return DAY_NAMES[(weekday - 1 + 7) % 7] ?? ''
}

export interface WeekGridProps {
  layout: WeekGridLayout<AdminSession>
  today: IsoDate
  selectedId?: number
  onPick: (s: AdminSession) => void
  /** Click / Enter on an empty slot: create a class on that day at that time ("10:30"). */
  onCreateAt?: (date: IsoDate, time: string) => void
}

interface Slot {
  date: IsoDate
  min: number
}

const DEFAULT_SLOT = 9 * 60

function focusVisible(el: HTMLElement): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

export function sessionCount(s: AdminSession): string {
  const n = t('schedule.count', { n: s.booked_count, cap: s.capacity })
  if (s.status === 'cancelled') return t('schedule.cancelled')
  return s.template_id === null ? `${t('schedule.once')} · ${n}` : n
}

export function WeekGrid({ layout, today, selectedId, onPick, onCreateAt }: WeekGridProps): ReactElement {
  const cols: CSSProperties = { gridTemplateColumns: `52px repeat(${layout.columns - 1}, minmax(0, 1fr))` }
  const minWidth = Math.max(720, 52 + (layout.columns - 1) * 84)
  const helpId = useId()
  const [slot, setSlot] = useState<Slot | null>(null)
  const [announce, setAnnounce] = useState('')
  const lastMin = useRef<number | null>(null)
  const pointerDown = useRef(false)
  const columns = useRef(new Map<IsoDate, HTMLDivElement>())

  const clampMin = (min: number): number => moveSlot(min, 0, layout)
  const dayLabel = (date: IsoDate): string => `${dayName(weekdayOf(date))} ${dayNumber(date)}`
  const pointerSlot = (e: MouseEvent<HTMLDivElement>): number =>
    slotAt(e.clientY - e.currentTarget.getBoundingClientRect().top, layout)

  const show = (next: Slot, kbd = false): void => {
    lastMin.current = next.min
    setSlot((cur) => (cur && cur.date === next.date && cur.min === next.min ? cur : next))
    if (kbd) setAnnounce(t('schedule.slotAria', { day: dayLabel(next.date), time: minutesToTime(next.min) }))
  }

  const create = (date: IsoDate, min: number): void => onCreateAt?.(date, minutesToTime(min))

  const onKey = (e: KeyboardEvent<HTMLDivElement>, date: IsoDate): void => {
    const cur = slot?.date === date ? slot.min : clampMin(lastMin.current ?? DEFAULT_SLOT)
    const i = layout.days.findIndex((d) => d.date === date)
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowDown':
        e.preventDefault()
        show({ date, min: moveSlot(cur, e.key === 'ArrowUp' ? -1 : 1, layout) }, true)
        return
      case 'ArrowLeft':
      case 'ArrowRight': {
        const next = layout.days[i + (e.key === 'ArrowLeft' ? -1 : 1)]
        if (!next) return
        e.preventDefault()
        lastMin.current = cur
        columns.current.get(next.date)?.focus()
        return
      }
      case 'Enter':
      case ' ':
        e.preventDefault()
        create(date, cur)
        return
    }
  }

  const slotDay = slot ? layout.days.find((d) => d.date === slot.date) : undefined
  const placed = slot && slotDay ? slotPlacement(slot.min, layout) : null

  return (
    <section aria-label={t('schedule.grid')} className="overflow-x-auto rounded-2xl border border-bd bg-sf">
      <div style={{ minWidth }}>
        <div className="grid border-b border-bd" style={cols}>
          <div />
          {layout.days.map((d) => {
            const isToday = d.date === today
            return (
              <div key={d.date} className="border-l border-bd px-1.5 py-2.5 text-center" style={{ gridColumn: `${d.col} / span ${d.lanes}` }}>
                <div className="text-xs font-medium text-tx3">{weekdayShort(d.date)}</div>
                <div
                  className={cx(
                    'mx-auto mt-0.5 flex size-[30px] items-center justify-center rounded-full text-base font-semibold',
                    isToday ? 'bg-ac text-acfg' : 'text-tx',
                  )}
                >
                  {dayNumber(d.date)}
                </div>
              </div>
            )
          })}
        </div>
        <div
          className="grid"
          style={{
            ...cols,
            gridTemplateRows: `repeat(${layout.rows}, ${ROW_PX}px)`,
            backgroundImage: 'linear-gradient(var(--bd) 1px, transparent 1px)',
            backgroundSize: `100% ${ROW_PX * 4}px`,
          }}
        >
          {layout.hours.map((h) => (
            <div
              key={h.label}
              className="pt-1 pr-2 text-right text-[11px] text-tx3 tabular-nums"
              style={{ gridColumn: 1, gridRow: `${h.row} / span 4` }}
            >
              {h.label}
            </div>
          ))}
          {layout.days.map((d) => {
            const style: CSSProperties = {
              gridColumn: `${d.col} / span ${d.lanes}`,
              gridRow: `1 / span ${layout.rows}`,
              background: d.date === today ? 'color-mix(in srgb, var(--ac) 5%, transparent)' : undefined,
            }
            if (!onCreateAt) return <div key={d.date} className="border-l border-bd" style={style} />
            const min = slot?.date === d.date ? slot.min : clampMin(lastMin.current ?? DEFAULT_SLOT)
            return (
              <div
                key={d.date}
                ref={(el) => {
                  if (el) columns.current.set(d.date, el)
                  else columns.current.delete(d.date)
                }}
                role="button"
                tabIndex={0}
                aria-label={t('schedule.slotAria', { day: dayLabel(d.date), time: minutesToTime(min) })}
                aria-describedby={helpId}
                data-date={d.date}
                className="cursor-pointer border-l border-bd outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--ac)]"
                style={style}
                onMouseDown={() => {
                  pointerDown.current = true
                }}
                onMouseMove={(e) => show({ date: d.date, min: pointerSlot(e) })}
                onMouseLeave={() => setSlot(null)}
                onClick={(e) => {
                  pointerDown.current = false
                  create(d.date, pointerSlot(e))
                }}
                onFocus={(e) => {
                  // Keyboard focus shows the slot; a mouse click (or focus coming back after a popup the
                  // mouse opened) does not, the pointer hover already does.
                  if (pointerDown.current || !focusVisible(e.currentTarget)) return
                  show({ date: d.date, min: clampMin(lastMin.current ?? DEFAULT_SLOT) })
                }}
                onBlur={() => {
                  pointerDown.current = false
                  setSlot((cur) => (cur?.date === d.date ? null : cur))
                }}
                onKeyDown={(e) => onKey(e, d.date)}
              />
            )
          })}
          {placed && slotDay && (
            <div
              aria-hidden="true"
              data-testid="slot-highlight"
              className="pointer-events-none mx-[3px] flex items-start gap-1 overflow-hidden rounded-lg px-[7px] py-[5px] text-[11px] leading-none font-semibold text-ac tabular-nums"
              style={{
                gridColumn: `${slotDay.col} / span ${slotDay.lanes}`,
                gridRow: `${placed.row} / span ${placed.span}`,
                border: '1.5px solid var(--ac)',
                background: 'color-mix(in srgb, var(--ac) 12%, var(--sf))',
              }}
            >
              <IconPlus size={11} strokeWidth={2.6} />
              {placed.label}
            </div>
          )}
          {layout.items.map(({ session: s, col, colSpan, row, rowSpan }) => {
            const once = s.template_id === null
            const cancelled = s.status === 'cancelled'
            const on = s.id === selectedId
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onPick(s)}
                aria-pressed={on}
                aria-label={t('schedule.sessionAria', {
                  name: s.activity.name,
                  day: dayName(weekdayOf(s.local_date)),
                  from: s.start_local,
                  to: s.end_local,
                  once,
                  cancelled,
                })}
                className={cx(
                  'z-[1] mx-[3px] my-0.5 flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-lg px-[7px] py-[5px] text-left text-tx',
                  cancelled && 'opacity-60',
                )}
                style={{
                  gridColumn: `${col} / span ${colSpan}`,
                  gridRow: `${row} / span ${rowSpan}`,
                  border: once ? '1.5px dashed var(--tx3)' : 0,
                  background: cancelled ? 'var(--sf2)' : `color-mix(in srgb, ${s.activity.color} 18%, var(--sf))`,
                  boxShadow: on ? '0 0 0 2px var(--ac)' : 'none',
                }}
              >
                <span className="flex min-w-0 items-start gap-[5px]">
                  <span className="mt-1 size-[7px] shrink-0 rounded-[2px]" style={{ background: s.activity.color }} />
                  <span className={cx('line-clamp-2 text-xs leading-[1.25] font-semibold', cancelled && 'line-through')}>{s.activity.name}</span>
                </span>
                <span className="truncate text-[11px] text-tx2 tabular-nums">
                  {s.start_local}–{s.end_local}
                </span>
                <span className="truncate text-[11px] text-tx2">{sessionCount(s)}</span>
              </button>
            )
          })}
        </div>
      </div>
      {onCreateAt && (
        <>
          <p id={helpId} className="sr-only">
            {t('schedule.slotHelp')}
          </p>
          <p className="sr-only" aria-live="polite">
            {announce}
          </p>
        </>
      )}
    </section>
  )
}
