// Student rows: desktop table (AdminStudents) and phone list (AdminMobileStudents).
// Teachers (canHold = false) get no "Pausa" column or switch (AdminStudentsTeacher).
import type { ReactElement } from 'react'
import { formatDate } from '@/i18n/format'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { formatPhone } from '@/lib/phone'
import { Avatar, StatusPill, Switch, Tag } from '@/ui'
import type { Student } from '../api'
import { gridStyle } from '../common'

/** "8 dic" (this year) / "8 dic 2025". */
export function shortDate(iso: string, tz: string, now: Date = new Date()): string {
  const full = formatDate(iso, tz, 'es')
  const year = formatDate(now, tz, 'es').slice(-4)
  return full.endsWith(year) ? full.replace(/ \d{4}$/, '') : full
}

export function accessLine(s: Student, tz: string): { text: string; warn: boolean } {
  if (!s.first_login_at) return { text: t('students.notYet'), warn: true }
  if (s.last_login_at) return { text: t('students.lastLogin', { date: shortDate(s.last_login_at, tz) }), warn: false }
  return { text: t('students.signedIn'), warn: false }
}

export function studentColumns(canHold: boolean): string {
  return `minmax(230px, 2.4fr) 1.4fr 1.3fr 0.8fr 1.2fr${canHold ? ' 64px' : ''}`
}

export interface StudentsTableProps {
  students: Student[]
  tz: string
  canHold: boolean
  desktop: boolean
  selectedId?: number
  onEdit: (s: Student) => void
  onToggleHold: (s: Student) => void
}

function ScheduleTags({ s }: { s: Student }): ReactElement {
  if (s.schedules.length === 0) return <span className="text-xs text-tx3">{t('students.noSchedules')}</span>
  return (
    <span className="flex min-w-0 flex-wrap gap-1">
      {s.schedules.map((x) => (
        <Tag key={x.id} className="max-w-full truncate">
          {x.name}
        </Tag>
      ))}
    </span>
  )
}

export function StudentsTable({ students, tz, canHold, desktop, selectedId, onEdit, onToggleHold }: StudentsTableProps): ReactElement {
  if (!desktop) {
    return (
      <ul className="m-0 list-none p-0">
        {students.map((s, i) => {
          const hold = s.status === 'hold'
          const schedules = s.schedules.map((x) => x.name).join(', ') || t('students.noSchedules')
          return (
            <li key={s.id} className={cx('flex items-center gap-3 py-2.5 pr-2 pl-3.5', i > 0 && 'border-t border-bd')}>
              <button
                type="button"
                onClick={() => onEdit(s)}
                aria-label={t('students.editAria', { name: s.full_name })}
                className="flex min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 text-left text-tx"
              >
                <Avatar name={s.full_name} photoUrl={s.photo_url} size={38} tone={hold ? 'warn' : 'neutral'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{s.full_name}</span>
                  <span className={cx('mt-0.5 block truncate text-[13px]', hold ? 'text-wtx' : 'text-tx3')}>
                    {hold
                      ? t('students.holdSinceLong', { date: s.hold_since ? shortDate(s.hold_since, tz) : '' })
                      : `${schedules} · ${t('students.upcoming', { n: s.upcoming_bookings })}`}
                  </span>
                </span>
              </button>
              {canHold && (
                <Switch
                  size="lg"
                  checked={hold}
                  onChange={() => onToggleHold(s)}
                  label={hold ? t('students.unholdAria', { name: s.full_name }) : t('students.holdAria', { name: s.full_name })}
                />
              )}
            </li>
          )
        })}
      </ul>
    )
  }

  const cols = studentColumns(canHold)
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[760px]">
        <div className="grid h-10 items-center gap-3 pr-2 pl-4 text-xs font-semibold text-tx3" style={gridStyle(cols)}>
          <span>{t('students.col.student')}</span>
          <span>{t('students.col.phone')}</span>
          <span>{t('students.col.schedules')}</span>
          <span>{t('students.col.upcoming')}</span>
          <span>{t('students.col.status')}</span>
          {canHold && <span className="text-center">{t('students.col.hold')}</span>}
        </div>
        {students.map((s) => {
          const hold = s.status === 'hold'
          const access = accessLine(s, tz)
          return (
            <div
              key={s.id}
              className={cx('grid items-center gap-3 border-t border-bd py-1.5 pr-2 pl-4 text-sm', s.id === selectedId && 'bg-acs')}
              style={gridStyle(cols)}
            >
              <button
                type="button"
                onClick={() => onEdit(s)}
                aria-label={t('students.editAria', { name: s.full_name })}
                className="flex min-w-0 items-center gap-3 border-0 bg-transparent p-0 text-left text-tx"
              >
                <Avatar name={s.full_name} photoUrl={s.photo_url} size={36} tone={hold ? 'warn' : 'neutral'} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{s.full_name}</span>
                  <span className={cx('block truncate text-xs', access.warn ? 'text-wtx' : 'text-tx3')}>{access.text}</span>
                </span>
              </button>
              <span className="whitespace-nowrap text-tx2 tabular-nums">{formatPhone(s.phone)}</span>
              <ScheduleTags s={s} />
              <span className="text-tx2 tabular-nums">{hold ? t('dash') : s.upcoming_bookings}</span>
              <span>
                {hold ? (
                  <StatusPill tone="warn">
                    {s.hold_since ? t('students.holdSince', { date: shortDate(s.hold_since, tz) }) : t('students.holdShort')}
                  </StatusPill>
                ) : (
                  <StatusPill tone="ok">{t('students.active')}</StatusPill>
                )}
              </span>
              {canHold && (
                <Switch
                  checked={hold}
                  onChange={() => onToggleHold(s)}
                  label={hold ? t('students.unholdAria', { name: s.full_name }) : t('students.holdAria', { name: s.full_name })}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
