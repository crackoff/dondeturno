// The student app inside a phone frame (design/Main.dc.html at 0.72 scale on desktop, 0.62 on phones).
// A still picture with sample data, not the real app: it is hidden from assistive technology and cannot be focused.
import type { ReactElement } from 'react'
import { cx } from '@/lib/cx'
import { ClassButton, ClassRow } from '@/student/ClassCard'
import type { ClassButtonState } from '@/student/booking'
import { GlassCard, GymTile, IconCalendar, IconCalendarCheck, IconChevronLeft, IconChevronRight } from '@/ui'

interface SampleClass {
  from: string
  to: string
  color: string
  name: string
  meta: string
  state: ClassButtonState
}

interface SampleDay {
  label: string
  classes: SampleClass[]
}

const RED = '#E5484D'
const BLUE = '#3E63DD'
const ORANGE = '#F76B15'
const GREEN = '#46A758'
const SKY = '#0797D6'

const WEEK = [
  { wd: 'Lun', n: 7, busy: false },
  { wd: 'Mar', n: 8, busy: true },
  { wd: 'Mié', n: 9, busy: true },
  { wd: 'Jue', n: 10, busy: true },
  { wd: 'Vie', n: 11, busy: false },
  { wd: 'Sáb', n: 12, busy: true },
  { wd: 'Dom', n: 13, busy: true },
]

const AGENDA: SampleDay[] = [
  {
    label: 'Hoy · mar 8 dic',
    classes: [
      { from: '08:00', to: '10:00', color: RED, name: 'Kayak Surf', meta: '2 h · quedan 4 lugares', state: 'booked' },
      { from: '09:00', to: '11:00', color: GREEN, name: 'SUP', meta: 'Se superpone con Kayak Surf', state: 'clash' },
    ],
  },
  {
    label: 'Mañana · mié 9 dic',
    classes: [
      { from: '09:00', to: '11:00', color: BLUE, name: 'Láser', meta: '2 h · quedan 5 lugares', state: 'open' },
      { from: '11:00', to: '13:00', color: SKY, name: 'Windsurf · Wingfoil', meta: '2 h · sin lugares', state: 'full' },
    ],
  },
  {
    label: 'jue 10 dic',
    classes: [
      { from: '08:00', to: '10:00', color: RED, name: 'Kayak Todes', meta: '2 h · quedan 6 lugares', state: 'open' },
      { from: '10:00', to: '11:30', color: ORANGE, name: 'Pampero', meta: '1 h 30 min · quedan 2 lugares', state: 'booked' },
    ],
  },
]

const LABELS = { book: 'Anotarme', booked: 'Reservado', full: 'Agotado' }

const navItem = 'flex h-[54px] flex-col items-center justify-center gap-[3px] rounded-[26px] text-[11px] font-medium text-tx2'

export function PhoneMock({ label }: { label: string }): ReactElement {
  return (
    <div
      role="img"
      aria-label={label}
      className={cx(
        'mx-auto shrink-0 rounded-[38px] bg-[#0F1A24] p-[7px] [--s:0.62] dark:bg-[#27333E] md:rounded-[44px] md:p-2 md:[--s:0.72]',
        'shadow-[0_24px_48px_rgba(0,0,0,0.18),0_6px_14px_rgba(0,0,0,0.10)] md:shadow-[0_30px_60px_rgba(0,0,0,0.18),0_6px_16px_rgba(0,0,0,0.10)]',
      )}
    >
      <div className="overflow-hidden rounded-[31px] md:rounded-[36px]" style={{ width: 'calc(390px * var(--s))', height: 'calc(844px * var(--s))' }}>
        <div inert aria-hidden="true" className="relative h-[844px] w-[390px] origin-top-left overflow-hidden bg-bg" style={{ transform: 'scale(var(--s))' }}>
          <GlassCard className="absolute inset-x-3 top-3 z-10 p-2">
            <div className="flex items-center gap-2.5 pl-1">
              <GymTile name="Náutico Ribera" color="#0A6E69" size={36} mark />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[19px] leading-[1.2] font-bold">Náutico Ribera</div>
                <div className="mt-px text-[13px] text-tx2">Diciembre 2026</div>
              </div>
              <span className="flex h-11 w-10 items-center justify-center text-tx2">
                <IconChevronLeft size={20} />
              </span>
              <span className="flex h-11 w-10 items-center justify-center text-tx2">
                <IconChevronRight size={20} />
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-7 gap-0.5">
              {WEEK.map((d) => {
                const on = d.n === 8
                return (
                  <span
                    key={d.n}
                    className={cx(
                      'flex h-[58px] flex-col items-center justify-center gap-0.5 rounded-[18px]',
                      on ? 'bg-ac text-acfg' : d.n < 8 ? 'text-tx3' : 'text-tx',
                    )}
                  >
                    <span className={cx('text-xs font-medium', on ? 'text-acfg' : 'text-tx3')}>{d.wd}</span>
                    <span className="text-[17px] font-semibold tabular-nums">{d.n}</span>
                    <span className={cx('size-[5px] rounded-[3px]', d.busy ? (on ? 'bg-acfg' : 'bg-ac') : 'bg-transparent')} />
                  </span>
                )
              })}
            </div>
          </GlassCard>

          <div className="absolute inset-0 overflow-hidden px-5 pt-[140px] pb-[116px]">
            {AGENDA.map((day) => (
              <section key={day.label}>
                <div className="mt-4 mb-2 text-[13px] font-semibold text-tx2">{day.label}</div>
                <div className="flex flex-col gap-2">
                  {day.classes.map((c) => (
                    <ClassRow
                      key={`${c.from}-${c.name}`}
                      from={c.from}
                      to={c.to}
                      color={c.color}
                      name={c.name}
                      meta={c.meta}
                      dim={c.state === 'clash'}
                      action={<ClassButton state={c.state} labels={LABELS} />}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>

          <GlassCard radius="nav" className="absolute right-6 bottom-[22px] left-6 z-10 grid grid-cols-3 gap-1 p-1.5">
            <span className={cx(navItem, 'bg-glassac font-semibold text-ac')}>
              <IconCalendar size={22} />
              Clases
            </span>
            <span className={navItem}>
              <span className="relative flex">
                <IconCalendarCheck size={22} />
                <span className="absolute -top-[7px] -right-[11px] box-border h-[19px] min-w-[19px] rounded-[10px] bg-badge px-[5px] text-center text-[11px] leading-[19px] font-bold text-white tabular-nums shadow-[0_0_0_2px_var(--sf)]">
                  2
                </span>
              </span>
              Turnos
            </span>
            <span className={navItem}>
              <span className="flex size-6 items-center justify-center rounded-full bg-acs text-[10px] font-bold tracking-[0.02em] text-ac">LM</span>
              Cuenta
            </span>
          </GlassCard>
        </div>
      </div>
    </div>
  )
}
