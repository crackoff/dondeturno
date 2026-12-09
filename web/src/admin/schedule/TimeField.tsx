// 24-hour time field: hour (00–23) and minute (5-minute steps) selects. Never AM/PM, whatever the device locale.
import type { ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { Select } from '@/ui'
import { HOURS, joinTime, minuteOptions, splitTime } from '../lib/time24'

export interface TimeFieldProps {
  /** Id of the hour select (the visible <Label htmlFor> points to it). */
  id: string
  /** Field name for the selects' accessible names ("Empieza"). */
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  className?: string
}

export function TimeField({ id, label, value, onChange, disabled, invalid, describedBy, className }: TimeFieldProps): ReactElement {
  const { h, m } = splitTime(value)
  return (
    <div role="group" aria-label={label} className={cx('flex items-center gap-1', className)}>
      <Select
        id={id}
        aria-label={t('time.hour', { field: label })}
        value={h}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        wrapperClassName="min-w-0 flex-1"
        className="tabular-nums"
        onChange={(e) => onChange(joinTime(e.target.value, m))}
      >
        {h === '' && <option value="">--</option>}
        {HOURS.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </Select>
      <span aria-hidden="true" className="font-semibold text-tx2">
        :
      </span>
      <Select
        aria-label={t('time.minute', { field: label })}
        value={m}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        wrapperClassName="min-w-0 flex-1"
        className="tabular-nums"
        onChange={(e) => onChange(joinTime(h === '' ? '00' : h, e.target.value))}
      >
        {m === '' && <option value="">--</option>}
        {minuteOptions(m).map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </Select>
    </div>
  )
}
