// Create / edit a schedule (name and date range). Delete lives here too.
import { useState, type FormEvent, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { Button, Dialog, FieldHint, Input, Label, toast } from '@/ui'
import { useDeleteSchedule, useSaveSchedule, type Schedule } from '../api'
import { ErrorBox, FieldError } from '../common'
import type { ConfirmFlow } from '../confirm'
import { addDays, type IsoDate } from '../lib/dates'
import { useAdminError } from '../lib/errors'

export interface ScheduleDialogProps {
  slug: string
  tz: string
  today: IsoDate
  /** Schedule to edit; undefined creates one. */
  schedule?: Schedule
  confirm: ConfirmFlow
  onClose: () => void
  onSaved: (s: Schedule) => void
  onDeleted?: () => void
}

export function ScheduleDialog({ slug, tz, today, schedule, confirm, onClose, onSaved, onDeleted }: ScheduleDialogProps): ReactElement {
  const [name, setName] = useState(schedule?.name ?? '')
  const [from, setFrom] = useState(schedule?.valid_from ?? today)
  const [to, setTo] = useState(schedule?.valid_to ?? addDays(today, 90))
  const [touched, setTouched] = useState(false)
  const save = useSaveSchedule(slug)
  const del = useDeleteSchedule(slug)
  const errorInfo = useAdminError(tz)
  const [error, setError] = useState<ReturnType<typeof errorInfo> | null>(null)

  const nameErr = touched && !name.trim() ? t('scheduleForm.err.name') : undefined
  const rangeErr = touched && from && to && to < from ? t('scheduleForm.err.range') : undefined

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    setTouched(true)
    if (!name.trim() || !from || !to || to < from) return
    setError(null)
    const body = { name: name.trim(), valid_from: from, valid_to: to }
    if (!schedule) {
      try {
        const s = await save.mutateAsync({ body })
        toast(t('scheduleForm.created'), { tone: 'success' })
        onSaved(s)
      } catch (err) {
        setError(errorInfo(err))
      }
      return
    }
    const changed = {
      ...(body.name !== schedule.name ? { name: body.name } : {}),
      ...(from !== schedule.valid_from ? { valid_from: from } : {}),
      ...(to !== schedule.valid_to ? { valid_to: to } : {}),
    }
    if (Object.keys(changed).length === 0) {
      onClose()
      return
    }
    let saved: Schedule | undefined
    const done = (): void => {
      toast(t('saved'), { tone: 'success' })
      if (saved) onSaved(saved)
      else onClose()
    }
    try {
      await confirm.run({
        title: t('scheduleForm.shrinkTitle'),
        message: t('scheduleForm.shrinkText'),
        confirmLabel: t('saveChanges'),
        action: async (c) => {
          saved = await save.mutateAsync({ id: schedule.id, body: changed, confirm: c })
        },
        onDone: done,
      })
    } catch (err) {
      setError(errorInfo(err))
    }
  }

  const remove = (): void => {
    if (!schedule) return
    confirm.ask({
      title: t('scheduleDelete.title'),
      message: t('scheduleDelete.text', { name: schedule.name }),
      confirmLabel: t('delete'),
      action: (c) => del.mutateAsync({ id: schedule.id, confirm: c }),
      onDone: () => {
        toast(t('scheduleDelete.done'))
        onDeleted?.()
      },
    })
  }

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      closeLabel={t('close')}
      title={schedule ? t('scheduleForm.editTitle') : t('scheduleForm.newTitle')}
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)} noValidate>
        <div>
          <Label htmlFor="sch-name">{t('scheduleForm.name')}</Label>
          <Input
            id="sch-name"
            value={name}
            maxLength={120}
            placeholder={t('scheduleForm.namePh')}
            invalid={!!nameErr}
            aria-describedby={nameErr ? 'sch-name-err' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          <FieldError id="sch-name-err">{nameErr}</FieldError>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="sch-from">{t('scheduleForm.from')}</Label>
            <Input id="sch-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="sch-to">{t('scheduleForm.to')}</Label>
            <Input
              id="sch-to"
              type="date"
              value={to}
              min={from}
              invalid={!!rangeErr}
              aria-describedby={rangeErr ? 'sch-range-err' : undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </div>
        {rangeErr ? <FieldError id="sch-range-err">{rangeErr}</FieldError> : !schedule && <FieldHint>{t('scheduleForm.hint')}</FieldHint>}
        <ErrorBox info={error} />
        <div className="flex gap-2.5 pt-1">
          {schedule ? (
            <Button variant="danger" onClick={remove}>
              {t('delete')}
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
          )}
          <Button type="submit" className="flex-1" loading={save.isPending}>
            {schedule ? t('saveChanges') : t('scheduleForm.create')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
