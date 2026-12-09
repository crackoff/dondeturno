// "Nueva clase" / "Editar clase": a popup on desktop, a bottom sheet on phones.
// New weekly classes can take several weekdays at once (one template per day, created atomically).
// For a weekly class the Repetición switch chooses what to change: "Cada semana" edits the template
// (all future weeks), "Una sola vez" edits only this date. Times are 24-hour (TimeField).
import { Link } from '@tanstack/react-router'
import { useState, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { Alert, Button, FieldHint, IconRepeat, Input, Label, Segmented, Select, toast } from '@/ui'
import {
  useCreateSession,
  useCreateTemplate,
  useDeleteSession,
  useDeleteTemplate,
  useRoster,
  useUpdateSession,
  useUpdateTemplate,
  type Activity,
  type AdminSession,
  type Schedule,
} from '../api'
import { ErrorBox, FieldError, FormDialog } from '../common'
import type { ConfirmFlow } from '../confirm'
import {
  buildCreate,
  hasErrors,
  sessionDiff,
  sortedDays,
  templateDiff,
  toggleDay,
  validateClass,
  valuesFromSession,
  valuesFromTemplate,
  type ClassErrors,
  type ClassValues,
  type Repeat,
} from '../lib/classForm'
import { addDays, dateLong, dateShort, durationBetween, endTime, weekdayOf, weekdayShort, type IsoDate } from '../lib/dates'
import { useAdminError, type AdminErrorInfo } from '../lib/errors'
import { RosterRow } from './dialogs'
import { TimeField } from './TimeField'
import { dayName } from './WeekGrid'

const WEEKDAY_PLURAL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos']
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]
/** A Monday, to name weekdays with the shared short format ("Lun", "Mar", …). */
const A_MONDAY = '2026-12-07'

export function weekdayPlural(weekday: number): string {
  return WEEKDAY_PLURAL[weekday - 1] ?? ''
}

/** "lunes, miércoles y viernes" */
export function weekdaysPlural(days: readonly number[]): string {
  return new Intl.ListFormat('es', { style: 'long', type: 'conjunction' }).format(sortedDays(days).map(weekdayPlural))
}

/** `start`: time picked on the grid ("10:30"). */
export type ClassFormMode = { kind: 'create'; date: IsoDate; start?: string } | { kind: 'edit'; session: AdminSession }

export interface ClassFormProps {
  slug: string
  tz: string
  schedule: Schedule
  activities: Activity[]
  mode: ClassFormMode
  confirm: ConfirmFlow
  onClose: () => void
  onCancelDate: (s: AdminSession) => void
  onRoster: (s: AdminSession) => void
}

export function ClassForm({ slug, tz, schedule, activities, mode, confirm, onClose, onCancelDate, onRoster }: ClassFormProps): ReactElement {
  const session = mode.kind === 'edit' ? mode.session : undefined
  const tpl = session?.template ?? null
  const isWeekly = !!session && session.template_id !== null && tpl !== null
  const cancelled = session?.status === 'cancelled'
  const started = session ? new Date(session.starts_at).getTime() <= Date.now() : false
  const canPickScope = !session || (isWeekly && !cancelled && !started)
  const readOnly = !!session && !isWeekly && (cancelled || started)

  const initialRepeat: Repeat = session ? (isWeekly ? 'weekly' : 'once') : 'weekly'
  const initialValues = (r: Repeat): ClassValues => {
    if (!session) {
      const date = mode.kind === 'create' ? mode.date : ''
      const start = (mode.kind === 'create' && mode.start) || '09:00'
      const wd = weekdayOf(date)
      return { activityId: null, weekday: wd, weekdays: [wd], date, start, end: endTime(start, 60), capacity: '' }
    }
    if (r === 'weekly' && tpl) return valuesFromTemplate(tpl, session.local_date)
    return valuesFromSession(session)
  }

  const [repeat, setRepeat] = useState<Repeat>(initialRepeat)
  const [values, setValues] = useState<ClassValues>(() => initialValues(initialRepeat))
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<AdminErrorInfo | null>(null)
  const errorInfo = useAdminError(tz)

  const createTemplate = useCreateTemplate(slug)
  const createSession = useCreateSession(slug)
  const updateTemplate = useUpdateTemplate(slug)
  const updateSession = useUpdateSession(slug)
  const deleteTemplate = useDeleteTemplate(slug)
  const deleteSession = useDeleteSession(slug)
  const saving = createTemplate.isPending || createSession.isPending || updateTemplate.isPending || updateSession.isPending

  const creating = !session
  const multiDays = creating && repeat === 'weekly'
  const errors: ClassErrors = touched ? validateClass(values, repeat, creating) : {}
  const set = (patch: Partial<ClassValues>): void => setValues((v) => ({ ...v, ...patch }))

  const choices = activities.filter((a) => a.active || a.id === values.activityId)
  const selected = activities.find((a) => a.id === values.activityId)

  const pickActivity = (id: number): void => {
    const a = activities.find((x) => x.id === id)
    if (!a) return
    if (session) set({ activityId: id })
    else set({ activityId: id, end: endTime(values.start, a.default_duration_min), capacity: String(a.default_capacity) })
  }

  const changeStart = (start: string): void => {
    const d = durationBetween(values.start, values.end)
    set(d !== null && /^\d{2}:\d{2}$/.test(start) ? { start, end: endTime(start, d) } : { start })
  }

  const changeRepeat = (r: Repeat): void => {
    setRepeat(r)
    setError(null)
    if (session) setValues(initialValues(r))
  }

  const done = (msg: string): void => {
    toast(msg, { tone: 'success' })
    onClose()
  }

  const save = async (): Promise<void> => {
    setTouched(true)
    setError(null)
    if (hasErrors(validateClass(values, repeat, creating))) return
    try {
      if (!session) {
        const req = buildCreate(values, repeat, schedule.id)
        const n = req.kind === 'template' ? (req.body.weekdays?.length ?? 1) : 1
        if (req.kind === 'template') await createTemplate.mutateAsync(req.body)
        else await createSession.mutateAsync(req.body)
        done(n > 1 ? t('classForm.createdMany', { n }) : t('classForm.created'))
        return
      }
      if (repeat === 'weekly' && tpl) {
        const body = templateDiff(values, tpl)
        if (Object.keys(body).length === 0) return onClose()
        await confirm.run({
          title: t('classForm.changeTitle'),
          message: t('classForm.changeText'),
          confirmLabel: t('saveChanges'),
          action: (c) => updateTemplate.mutateAsync({ id: tpl.id, body, confirm: c }),
          onDone: () => done(t('classForm.saved')),
        })
        return
      }
      const body = sessionDiff(values, session)
      if (Object.keys(body).length === 0) return onClose()
      await updateSession.mutateAsync({ id: session.id, body })
      done(t('classForm.saved'))
    } catch (err) {
      setError(errorInfo(err))
    }
  }

  const remove = (): void => {
    if (!session) return
    const name = session.activity.name
    if (isWeekly && tpl) {
      confirm.ask({
        title: t('deleteClass.title'),
        message: t('deleteClass.weekly', { name, day: weekdayPlural(tpl.weekday) }),
        confirmLabel: t('delete'),
        action: (c) => deleteTemplate.mutateAsync({ id: tpl.id, confirm: c }),
        onDone: () => done(t('deleteClass.done')),
      })
      return
    }
    confirm.ask({
      title: t('deleteClass.title'),
      message: t('deleteClass.once', { name, date: dateShort(session.local_date) }),
      confirmLabel: t('delete'),
      action: (c) => deleteSession.mutateAsync({ id: session.id, confirm: c }),
      onDone: () => done(t('deleteClass.done')),
    })
  }

  const repText = (): string => {
    if (session && isWeekly && repeat === 'once') return t('classForm.scopeOneText', { date: dateShort(session.local_date) })
    if (repeat === 'once') return t('classForm.onceText', { date: values.date ? dateShort(values.date) : '…' })
    return t('classForm.repeatsText', {
      day: multiDays ? (values.weekdays.length > 0 ? weekdaysPlural(values.weekdays) : '…') : weekdayPlural(values.weekday),
      from: dateLong(tpl?.valid_from ?? schedule.valid_from),
      to: dateLong(tpl?.valid_to ?? schedule.valid_to),
    })
  }

  const noActivities = !session && activities.filter((a) => a.active).length === 0

  const capacityField = (
    <div>
      <Label htmlFor="cf-cap">{t('classForm.capacity')}</Label>
      <Input
        id="cf-cap"
        type="number"
        inputMode="numeric"
        min={1}
        max={500}
        value={values.capacity}
        disabled={readOnly}
        invalid={errors.capacity}
        aria-describedby={errors.capacity ? 'cf-cap-err' : undefined}
        onChange={(e) => set({ capacity: e.target.value })}
      />
    </div>
  )

  return (
    <FormDialog
      onClose={onClose}
      title={session ? t('classForm.editTitle') : t('classForm.newTitle')}
      subtitle={
        session ? (
          <>
            <span className="size-2 shrink-0 rounded-[2px]" style={{ background: session.activity.color }} />
            {session.activity.name} · {dayName(weekdayOf(session.local_date))} {dateShort(session.local_date).replace(/^\S+ /, '')}
          </>
        ) : (
          schedule.name
        )
      }
      footer={
        readOnly ? (
          <Button variant="outline" block onClick={onClose}>
            {t('close')}
          </Button>
        ) : (
          <>
            {session ? (
              <Button variant="danger" onClick={remove}>
                {t('delete')}
              </Button>
            ) : (
              <Button variant="outline" onClick={onClose}>
                {t('cancel')}
              </Button>
            )}
            <Button className="flex-1" loading={saving} disabled={noActivities} onClick={() => void save()}>
              {session ? t('saveChanges') : t('classForm.add')}
            </Button>
          </>
        )
      }
    >
      {noActivities && (
        <Alert tone="warn" role="status">
          <Link to="/admin/$slug/actividades" params={{ slug }} className="font-semibold">
            {t('classForm.noActivities')}
          </Link>
        </Alert>
      )}
      {cancelled && (
        <Alert tone="danger" role="status">
          {t('classForm.cancelledNotice', { reason: session?.cancel_reason ?? '' })}
        </Alert>
      )}
      {started && !cancelled && <Alert tone="warn">{t('classForm.startedNotice')}</Alert>}

      <div>
        <Label htmlFor="cf-act">{t('classForm.activity')}</Label>
        <Select
          id="cf-act"
          dotColor={selected?.color}
          value={values.activityId ?? ''}
          disabled={readOnly}
          aria-invalid={errors.activity || undefined}
          aria-describedby={errors.activity ? 'cf-act-err' : undefined}
          onChange={(e) => pickActivity(Number(e.target.value))}
        >
          {values.activityId === null && (
            <option value="" disabled>
              {t('classForm.activityPick')}
            </option>
          )}
          {choices.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <FieldError id="cf-act-err">{errors.activity && t('classForm.err.activity')}</FieldError>
      </div>

      {canPickScope && (
        <fieldset className="m-0 border-0 p-0">
          <legend className="lbl" style={{ padding: 0 }}>
            {t('classForm.repeat')}
          </legend>
          <Segmented<Repeat>
            label={t('classForm.repeat')}
            value={repeat}
            onChange={changeRepeat}
            options={[
              { value: 'weekly', label: t('classForm.weekly'), icon: <IconRepeat size={16} /> },
              { value: 'once', label: t('classForm.once') },
            ]}
          />
        </fieldset>
      )}

      {multiDays && (
        <fieldset className="m-0 border-0 p-0" aria-describedby={errors.weekdays ? 'cf-days-err' : 'cf-days-hint'}>
          <legend className="lbl" style={{ padding: 0 }}>
            {t('classForm.days')}
          </legend>
          <div className="flex gap-1.5">
            {WEEKDAYS.map((d) => {
              const on = values.weekdays.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={dayName(d)}
                  onClick={() => set({ weekdays: toggleDay(values.weekdays, d) })}
                  className={cx(
                    'flex h-10 min-w-0 flex-1 items-center justify-center rounded-[10px] border p-0 text-[13px] font-semibold',
                    on ? 'border-ac bg-ac text-acfg' : 'border-bd bg-sf text-tx2',
                    errors.weekdays && !on && 'border-dng',
                  )}
                >
                  {weekdayShort(addDays(A_MONDAY, d - 1))}
                </button>
              )
            })}
          </div>
          {errors.weekdays ? (
            <FieldError id="cf-days-err">{t('classForm.err.weekdays')}</FieldError>
          ) : (
            <FieldHint id="cf-days-hint">{t('classForm.daysHint')}</FieldHint>
          )}
        </fieldset>
      )}

      <div className="grid grid-cols-2 gap-3">
        {multiDays ? null : repeat === 'weekly' ? (
          <div>
            <Label htmlFor="cf-day">{t('classForm.day')}</Label>
            <Select id="cf-day" value={values.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
              {WEEKDAYS.map((d) => (
                <option key={d} value={d}>
                  {dayName(d)}
                </option>
              ))}
            </Select>
          </div>
        ) : (
          <div>
            <Label htmlFor="cf-date">{t('classForm.date')}</Label>
            <Input
              id="cf-date"
              type="date"
              value={values.date}
              min={schedule.valid_from}
              max={schedule.valid_to}
              disabled={readOnly}
              invalid={errors.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          </div>
        )}
        {!multiDays && capacityField}
        <div>
          <Label htmlFor="cf-from">{t('classForm.start')}</Label>
          <TimeField
            id="cf-from"
            label={t('classForm.start')}
            value={values.start}
            disabled={readOnly}
            invalid={errors.time}
            onChange={changeStart}
          />
        </div>
        <div>
          <Label htmlFor="cf-to">{t('classForm.end')}</Label>
          <TimeField
            id="cf-to"
            label={t('classForm.end')}
            value={values.end}
            disabled={readOnly}
            invalid={errors.time}
            describedBy={errors.time ? 'cf-time-err' : undefined}
            onChange={(end) => set({ end })}
          />
        </div>
        {multiDays && capacityField}
      </div>
      <FieldError id="cf-time-err">{errors.time && t('classForm.err.time')}</FieldError>
      <FieldError id="cf-cap-err">{errors.capacity && t('classForm.err.capacity')}</FieldError>
      <FieldError>{errors.date && t('classForm.err.date')}</FieldError>

      {!readOnly && (
        <div className="rounded-xl bg-sf2 px-3 py-2.5 text-[13px] leading-[1.45] text-tx2">
          {repText()}
          {session?.overridden && repeat === 'weekly' && <span className="mt-1 block">{t('classForm.overriddenText')}</span>}
        </div>
      )}

      {session && isWeekly && !cancelled && !started && (
        <Button variant="danger-ghost" size="custom" className="h-9 self-start px-0 text-[13px]" onClick={() => onCancelDate(session)}>
          {t('classForm.cancelOne', { date: dateShort(session.local_date) })}
        </Button>
      )}

      <ErrorBox info={error} />

      {session && !cancelled && <PanelRoster slug={slug} session={session} onRoster={() => onRoster(session)} />}
    </FormDialog>
  )
}

function PanelRoster({ slug, session, onRoster }: { slug: string; session: AdminSession; onRoster: () => void }): ReactElement {
  const roster = useRoster(slug, session.booked_count > 0 ? session.id : undefined)
  const list = roster.data?.students ?? []
  return (
    <div className="border-t border-bd pt-3.5">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[13px] font-semibold text-tx2">{t('classForm.roster', { date: dateShort(session.local_date) })}</span>
        <span className="text-[13px] font-semibold tabular-nums">
          {session.booked_count} / {session.capacity}
        </span>
      </div>
      {session.booked_count === 0 ? (
        <p className="m-0 text-[13px] text-tx3">{t('classForm.rosterEmpty')}</p>
      ) : (
        <>
          {list.slice(0, 4).map((e) => (
            <RosterRow key={e.booking_id} entry={e} />
          ))}
          {list.length > 0 && (
            <button
              type="button"
              onClick={onRoster}
              className="border-0 bg-transparent pt-1 pl-[38px] text-left text-[13px] text-tx3 hover:text-ac"
            >
              {list.length > 4 ? `${t('more', { n: list.length - 4 })} · ${t('classForm.rosterAll')}` : t('classForm.rosterAll')}
            </button>
          )}
        </>
      )}
    </div>
  )
}
