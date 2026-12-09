// Glass top bar of the student app: gym, month, week arrows and the 7-day strip (Main artboard).
import type { ReactElement } from 'react'
import type { Gym } from '@/api/types'
import { useLocale } from '@/i18n/locale'
import { useStudentT } from '@/i18n/student'
import { cx } from '@/lib/cx'
import { GlassCard, GymTile, IconChevronLeft, IconChevronRight } from '@/ui'
import { dayLabel, dayNumber, monthYear, weekdayShort, type DayKey } from './dates'

export interface WeekHeaderProps {
  gym: Gym
  days: DayKey[]
  selected: DayKey
  today: DayKey
  /** Days that have classes (dot under the number). */
  busyDays: ReadonlySet<DayKey>
  canGoBack: boolean
  onSelect: (day: DayKey) => void
  onPrev: () => void
  onNext: () => void
}

const arrowClass =
  'flex h-11 w-10 shrink-0 items-center justify-center rounded-[14px] border-0 bg-transparent text-tx2 disabled:opacity-35'

export function WeekHeader({ gym, days, selected, today, busyDays, canGoBack, onSelect, onPrev, onNext }: WeekHeaderProps): ReactElement {
  const t = useStudentT()
  const locale = useLocale()
  const words = { today: t('day.today'), tomorrow: t('day.tomorrow') }

  return (
    <GlassCard className="fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-10 mx-auto max-w-[456px] p-2">
      <header className="flex items-center gap-2.5 pl-1">
        <GymTile name={gym.name} color={gym.color} logoUrl={gym.logo_url} size={36} />
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[19px] leading-[1.2] font-bold">{gym.name}</h1>
          <div className="mt-px text-[13px] text-tx2">{monthYear(selected, locale)}</div>
        </div>
        <button type="button" aria-label={t('week.prev')} title={t('week.prev')} disabled={!canGoBack} onClick={onPrev} className={arrowClass}>
          <IconChevronLeft size={20} />
        </button>
        <button type="button" aria-label={t('week.next')} title={t('week.next')} onClick={onNext} className={arrowClass}>
          <IconChevronRight size={20} />
        </button>
      </header>
      <div role="group" aria-label={t('week.days')} className="mt-1.5 grid grid-cols-7 gap-0.5">
        {days.map((d) => {
          const on = d === selected
          const busy = busyDays.has(d)
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={dayLabel(d, today, locale, words)}
              onClick={() => onSelect(d)}
              className={cx(
                'flex h-[58px] flex-col items-center justify-center gap-0.5 rounded-[18px] border-0 p-0',
                on ? 'bg-ac text-acfg' : cx('bg-transparent', d < today ? 'text-tx3' : 'text-tx'),
              )}
            >
              <span className={cx('text-xs font-medium', on ? 'text-acfg' : 'text-tx3')}>{weekdayShort(d, locale)}</span>
              <span className="text-[17px] font-semibold tabular-nums">{dayNumber(d, locale)}</span>
              <span aria-hidden="true" className={cx('size-[5px] rounded-[3px]', busy ? (on ? 'bg-acfg' : 'bg-ac') : 'bg-transparent')} />
            </button>
          )
        })}
      </div>
    </GlassCard>
  )
}
