// The two student views: the class calendar ("Clases") and the upcoming bookings ("Turnos").
import type { ReactElement, ReactNode } from 'react'
import type { Locale } from '@/i18n/core'
import { formatDuration, formatTime } from '@/i18n/format'
import { useLocale } from '@/i18n/locale'
import { useStudentT } from '@/i18n/student'
import { Button, EmptyState, Spinner } from '@/ui'
import { classButtonState, hasStarted } from './booking'
import { ClassButton, ClassRow } from './ClassCard'
import { dayLabel, groupByDay, type DayKey } from './dates'
import type { CalendarSession, MembershipStatus, MyBooking } from './types'

export interface CancelTarget {
  sessionId: number
  name: string
  startsAt: string
  endsAt: string
}

function DaySection({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <section>
      <h2 className="mt-4 mb-2 font-sans text-[13px] font-semibold tracking-normal text-tx2">{label}</h2>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  )
}

export function LoadingState({ label }: { label: string }): ReactElement {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-3 py-14 text-sm text-tx3">
      <Spinner size={24} className="text-ac" />
      <span>{label}</span>
    </div>
  )
}

export function ErrorState({ text, detail, retryLabel, onRetry }: { text: string; detail?: string; retryLabel: string; onRetry: () => void }): ReactElement {
  return (
    <EmptyState
      title={text}
      action={
        <Button variant="outline" onClick={onRetry}>
          {retryLabel}
        </Button>
      }
    >
      {detail}
    </EmptyState>
  )
}

function useDayWords(): { today: string; tomorrow: string } {
  const t = useStudentT()
  return { today: t('day.today'), tomorrow: t('day.tomorrow') }
}

export interface AgendaProps {
  /** Sessions to show (already limited to the selected day onward), sorted by start. */
  sessions: readonly CalendarSession[]
  tz: string
  today: DayKey
  now: Date
  membershipStatus: MembershipStatus
  busy: ReadonlySet<number>
  onBook: (s: CalendarSession) => void
  onCancel: (target: CancelTarget) => void
}

export function Agenda({ sessions, tz, today, now, membershipStatus, busy, onBook, onCancel }: AgendaProps): ReactElement {
  const t = useStudentT()
  const locale = useLocale()
  const words = useDayWords()
  const labels = { book: t('class.book'), booked: t('class.booked'), full: t('class.full') }

  if (sessions.length === 0) {
    return (
      <EmptyState>
        {t('calendar.empty1')}
        <br />
        {t('calendar.empty2')}
      </EmptyState>
    )
  }

  return (
    <>
      {groupByDay(sessions, tz).map((g) => (
        <DaySection key={g.day} label={dayLabel(g.day, today, locale, words)}>
          {g.items.map((s) => (
            <CalendarCard
              key={s.id}
              s={s}
              tz={tz}
              locale={locale}
              now={now}
              membershipStatus={membershipStatus}
              busy={busy.has(s.id)}
              labels={labels}
              onBook={onBook}
              onCancel={onCancel}
            />
          ))}
        </DaySection>
      ))}
    </>
  )
}

function CalendarCard({
  s,
  tz,
  locale,
  now,
  membershipStatus,
  busy,
  labels,
  onBook,
  onCancel,
}: {
  s: CalendarSession
  tz: string
  locale: Locale
  now: Date
  membershipStatus: MembershipStatus
  busy: boolean
  labels: { book: string; booked: string; full: string }
  onBook: (s: CalendarSession) => void
  onCancel: (target: CancelTarget) => void
}): ReactElement {
  const t = useStudentT()
  const state = classButtonState(s, membershipStatus, now)
  const from = formatTime(s.starts_at, tz, locale)
  const to = formatTime(s.ends_at, tz, locale)
  const clash = state === 'clash' && s.conflict_with ? s.conflict_with : null

  const meta = clash
    ? t('class.overlap', { name: clash.activity_name })
    : `${formatDuration(s.duration_min)} · ${s.spots_left > 0 || s.booked_by_me ? t('class.spotsLeft', { n: s.spots_left }) : t('class.noSpots')}`

  let ariaLabel: string | undefined
  if (state === 'open') ariaLabel = t('class.bookAria', { name: s.activity.name, time: from })
  else if (state === 'booked') ariaLabel = t('class.bookedAria')
  else if (state === 'bookedPast') ariaLabel = t('class.bookedPastAria')
  else if (state === 'hold') ariaLabel = t('class.holdAria')
  else if (state === 'closed') ariaLabel = t('class.closedAria')
  else if (clash)
    ariaLabel = t('class.clashAria', {
      name: clash.activity_name,
      from: formatTime(clash.starts_at, tz, locale),
      to: formatTime(clash.ends_at, tz, locale),
    })

  return (
    <ClassRow
      from={from}
      to={to}
      color={s.activity.color}
      name={s.activity.name}
      meta={meta}
      dim={state === 'clash'}
      action={
        <ClassButton
          state={state}
          labels={labels}
          ariaLabel={ariaLabel}
          busy={busy}
          onBook={() => onBook(s)}
          onCancel={() => onCancel({ sessionId: s.id, name: s.activity.name, startsAt: s.starts_at, endsAt: s.ends_at })}
        />
      }
    />
  )
}

export interface BookingListProps {
  bookings: readonly MyBooking[]
  tz: string
  today: DayKey
  now: Date
  busy: ReadonlySet<number>
  onCancel: (target: CancelTarget) => void
}

export function BookingList({ bookings, tz, today, now, busy, onCancel }: BookingListProps): ReactElement {
  const t = useStudentT()
  const locale = useLocale()
  const words = useDayWords()
  const labels = { book: t('class.book'), booked: t('class.booked'), full: t('class.full') }

  if (bookings.length === 0) {
    return (
      <EmptyState>
        {t('bookings.empty1')}
        <br />
        {t('bookings.empty2')}
      </EmptyState>
    )
  }

  return (
    <>
      {groupByDay(bookings, tz).map((g) => (
        <DaySection key={g.day} label={dayLabel(g.day, today, locale, words)}>
          {g.items.map((b) => {
            const minutes = Math.round((new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime()) / 60_000)
            const cancelled = b.session_status === 'cancelled'
            const started = hasStarted(b, now)
            return (
              <ClassRow
                key={b.id}
                from={formatTime(b.starts_at, tz, locale)}
                to={formatTime(b.ends_at, tz, locale)}
                color={b.activity.color}
                name={b.activity.name}
                dim={cancelled}
                meta={cancelled ? t('class.cancelledByGym') : `${formatDuration(minutes)} · ${b.schedule.name}`}
                action={
                  cancelled ? undefined : (
                    <ClassButton
                      state={started ? 'bookedPast' : 'booked'}
                      labels={labels}
                      ariaLabel={started ? t('class.bookedPastAria') : t('class.bookedAria')}
                      busy={busy.has(b.session_id) || b.id < 0}
                      onCancel={() => onCancel({ sessionId: b.session_id, name: b.activity.name, startsAt: b.starts_at, endsAt: b.ends_at })}
                    />
                  )
                }
              />
            )
          })}
        </DaySection>
      ))}
    </>
  )
}
