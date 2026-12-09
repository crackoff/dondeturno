// Phone layout of Horarios (AdminMobileSchedule): week strip, then the classes from the chosen day,
// grouped by day; a card opens to show who is booked and the actions.
import { useState, type ReactElement } from 'react'
import { formatAgendaDay } from '@/i18n/format'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { Button, IconChevronDown, Tag } from '@/ui'
import { useRoster, type AdminSession } from '../api'
import { dayNumber, weekDates, weekdayShort, type IsoDate } from '../lib/dates'
import { RosterRow } from './dialogs'

export interface MobileWeekProps {
  slug: string
  monday: IsoDate
  today: IsoDate
  selectedDay: IsoDate
  onSelectDay: (d: IsoDate) => void
  sessions: AdminSession[]
  onEdit: (s: AdminSession) => void
  onCancel: (s: AdminSession) => void
  onRoster: (s: AdminSession) => void
}

export function MobileWeek({ slug, monday, today, selectedDay, onSelectDay, sessions, onEdit, onCancel, onRoster }: MobileWeekProps): ReactElement {
  const [openId, setOpenId] = useState<number | null>(null)
  const days = weekDates(monday)
  const groups = days
    .filter((d) => d >= selectedDay)
    .map((d) => ({
      date: d,
      items: sessions.filter((s) => s.local_date === d).sort((a, b) => a.start_local.localeCompare(b.start_local)),
    }))
    .filter((g) => g.items.length > 0)

  return (
    <>
      <div role="group" aria-label={t('schedule.weekStrip')} className="-mx-1 grid grid-cols-7 gap-1">
        {days.map((d) => {
          const on = d === selectedDay
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={`${weekdayShort(d)} ${dayNumber(d)}`}
              onClick={() => onSelectDay(d)}
              className={cx(
                'flex h-16 flex-col items-center justify-center gap-[3px] rounded-[14px] border-0 p-0',
                on ? 'bg-ac text-acfg' : cx('bg-transparent', d < today ? 'text-tx3' : 'text-tx'),
              )}
            >
              <span className={cx('text-xs font-medium', on ? 'text-acfg' : 'text-tx3')}>{weekdayShort(d)}</span>
              <span className="text-lg font-semibold">{dayNumber(d)}</span>
            </button>
          )
        })}
      </div>
      <div className="-mx-5 border-t border-bd px-5">
        {groups.length === 0 ? (
          <p className="m-0 py-10 text-center text-sm text-tx3">{t('schedule.dayEmpty')}</p>
        ) : (
          groups.map((g) => (
            <section key={g.date}>
              <h2 className="mt-4 mb-2 font-sans text-[13px] font-semibold tracking-normal text-tx2">
                {formatAgendaDay(new Date(`${g.date}T12:00:00Z`), new Date(`${today}T12:00:00Z`), 'UTC', 'es')}
              </h2>
              <div className="flex flex-col gap-2">
                {g.items.map((s) => (
                  <ClassCard
                    key={s.id}
                    slug={slug}
                    session={s}
                    open={openId === s.id}
                    onToggle={() => setOpenId(openId === s.id ? null : s.id)}
                    onEdit={() => onEdit(s)}
                    onCancel={() => onCancel(s)}
                    onRoster={() => onRoster(s)}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </>
  )
}

function ClassCard({
  slug,
  session: s,
  open,
  onToggle,
  onEdit,
  onCancel,
  onRoster,
}: {
  slug: string
  session: AdminSession
  open: boolean
  onToggle: () => void
  onEdit: () => void
  onCancel: () => void
  onRoster: () => void
}): ReactElement {
  const cancelled = s.status === 'cancelled'
  const full = s.booked_count >= s.capacity
  const pct = s.capacity > 0 ? Math.min(100, Math.round((s.booked_count / s.capacity) * 100)) : 0
  const started = new Date(s.starts_at).getTime() <= Date.now()
  return (
    <article className={cx('overflow-hidden rounded-2xl border border-bd bg-sf', cancelled && 'opacity-70')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-3 border-0 bg-transparent px-3.5 py-3 text-left text-tx"
      >
        <span className="w-[46px] shrink-0 tabular-nums">
          <span className="block text-[15px] font-semibold">{s.start_local}</span>
          <span className="block text-[13px] text-tx3">{s.end_local}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-[7px]">
            <span className="size-[9px] shrink-0 rounded-[3px]" style={{ background: s.activity.color }} />
            <span className={cx('truncate text-[15px] font-semibold', cancelled && 'line-through')}>{s.activity.name}</span>
            {s.template_id === null && <Tag className="shrink-0 px-2 py-0.5">{t('schedule.once')}</Tag>}
          </span>
          <span className="mt-[7px] flex items-center gap-2">
            {cancelled ? (
              <span className="text-[13px] font-medium text-dng">{t('schedule.cancelled')}</span>
            ) : (
              <>
                <span className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-sf2">
                  <span className={cx('block h-1.5 rounded-[3px]', full ? 'bg-tx3' : 'bg-ac')} style={{ width: `${pct}%` }} />
                </span>
                <span className="text-[13px] whitespace-nowrap text-tx2 tabular-nums">
                  {full
                    ? t('schedule.countFull', { n: s.booked_count, cap: s.capacity })
                    : t('schedule.countBooked', { n: s.booked_count, cap: s.capacity })}
                </span>
              </>
            )}
          </span>
        </span>
        <IconChevronDown size={18} className={cx('shrink-0 text-tx3 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="border-t border-bd px-3.5 pt-2.5 pb-3.5">
          {!cancelled && <CardRoster slug={slug} session={s} onRoster={onRoster} />}
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={onEdit}>
              {t('schedule.editClass')}
            </Button>
            {!cancelled && !started && (
              <Button variant="secondary" className="flex-1 text-dng" onClick={onCancel}>
                {t('schedule.cancelDate')}
              </Button>
            )}
          </div>
        </div>
      )}
    </article>
  )
}

function CardRoster({ slug, session, onRoster }: { slug: string; session: AdminSession; onRoster: () => void }): ReactElement {
  const roster = useRoster(slug, session.booked_count > 0 ? session.id : undefined)
  const list = roster.data?.students ?? []
  return (
    <div className="mb-3">
      <div className="mb-1.5 text-xs font-semibold text-tx3">{t('classForm.rosterTitle')}</div>
      {session.booked_count === 0 ? (
        <p className="m-0 text-[13px] text-tx3">{t('classForm.rosterEmpty')}</p>
      ) : (
        <>
          {list.slice(0, 4).map((e) => (
            <div key={e.booking_id} className="py-[3px]">
              <RosterRow entry={e} size={30} />
            </div>
          ))}
          {list.length > 4 && (
            <button type="button" onClick={onRoster} className="border-0 bg-transparent py-0.5 pl-10 text-[13px] text-tx3 underline-offset-2 hover:underline">
              {t('more', { n: list.length - 4 })}
            </button>
          )}
        </>
      )}
    </div>
  )
}
