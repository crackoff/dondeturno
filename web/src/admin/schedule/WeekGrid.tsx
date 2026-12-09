// Desktop week grid (AdminSchedule artboard): days across, 15-minute rows down, overlapping classes in lanes.
import type { CSSProperties, ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import type { AdminSession } from '../api'
import { dayNumber, weekdayOf, weekdayShort, type IsoDate } from '../lib/dates'
import { ROW_PX, type WeekGridLayout } from '../lib/weekGrid'

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

export function dayName(weekday: number): string {
  return DAY_NAMES[(weekday - 1 + 7) % 7] ?? ''
}

export interface WeekGridProps {
  layout: WeekGridLayout<AdminSession>
  today: IsoDate
  selectedId?: number
  onPick: (s: AdminSession) => void
}

export function sessionCount(s: AdminSession): string {
  const n = t('schedule.count', { n: s.booked_count, cap: s.capacity })
  if (s.status === 'cancelled') return t('schedule.cancelled')
  return s.template_id === null ? `${t('schedule.once')} · ${n}` : n
}

export function WeekGrid({ layout, today, selectedId, onPick }: WeekGridProps): ReactElement {
  const cols: CSSProperties = { gridTemplateColumns: `52px repeat(${layout.columns - 1}, minmax(0, 1fr))` }
  const minWidth = Math.max(720, 52 + (layout.columns - 1) * 84)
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
          {layout.days.map((d) => (
            <div
              key={d.date}
              className="border-l border-bd"
              style={{
                gridColumn: `${d.col} / span ${d.lanes}`,
                gridRow: `1 / span ${layout.rows}`,
                background: d.date === today ? 'color-mix(in srgb, var(--ac) 5%, transparent)' : undefined,
              }}
            />
          ))}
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
    </section>
  )
}
