// "Nuevo estudiante" / "Editar estudiante" panel and the hold dialog.
import { useState, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { formatPhone, isCountryCode, type CountryCode } from '@/lib/phone'
import { Alert, Button, CheckboxRow, Dialog, FieldHint, Input, Label, PhoneInput, Switch, toast } from '@/ui'
import { useCreateStudent, useHoldStudent, useResendLink, useSaveStudent, type Schedule, type Student } from '../api'
import { ErrorBox, FieldError, SidePanel } from '../common'
import { useAdminError, useAdminErrorText, type AdminErrorInfo } from '../lib/errors'
import { accessLine, shortDate } from './StudentsTable'

/** Country and national part of an E.164 phone, for the edit form. */
export function splitPhone(e164: string, fallback: CountryCode): { country: CountryCode; number: string } {
  const prefixes: [string, CountryCode][] = [
    ['+598', 'UY'],
    ['+54', 'AR'],
    ['+55', 'BR'],
  ]
  for (const [dial, country] of prefixes) {
    if (e164.startsWith(dial)) return { country, number: formatPhone(e164).slice(dial.length).trim() }
  }
  return { country: fallback, number: e164 }
}

export interface StudentFormProps {
  slug: string
  tz: string
  gymName: string
  gymCountry: string
  canHold: boolean
  schedules: Schedule[]
  student?: Student
  onClose: () => void
  onHold: (s: Student) => void
  onUnhold: (s: Student) => void
}

export function StudentForm({ slug, tz, gymName, gymCountry, canHold, schedules, student, onClose, onHold, onUnhold }: StudentFormProps): ReactElement {
  const defaultCountry: CountryCode = isCountryCode(gymCountry) ? gymCountry : 'UY'
  const initialPhone = student ? splitPhone(student.phone, defaultCountry) : { country: defaultCountry, number: '' }
  const initialSchedules = student ? student.schedules.map((s) => s.id) : schedules.length === 1 ? [schedules[0]?.id ?? 0] : []

  const [name, setName] = useState(student?.full_name ?? '')
  const [country, setCountry] = useState<CountryCode>(initialPhone.country)
  const [phone, setPhone] = useState(initialPhone.number)
  const [picked, setPicked] = useState<number[]>(initialSchedules)
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<AdminErrorInfo | null>(null)
  const create = useCreateStudent(slug)
  const saveStudent = useSaveStudent(slug)
  const resend = useResendLink(slug)
  const errorInfo = useAdminError(tz)
  const errorText = useAdminErrorText()

  const nameErr = touched && !name.trim()
  const phoneErr = touched && !phone.trim()
  const phoneChanged = !student || phone.trim() !== initialPhone.number || country !== initialPhone.country

  const toggle = (id: number, on: boolean): void => setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)))

  const submit = (): void => {
    setTouched(true)
    setError(null)
    if (!name.trim() || !phone.trim()) return
    if (!student) {
      create.mutate(
        { full_name: name.trim(), phone: { country, phone: phone.trim() }, schedule_ids: picked },
        {
          onSuccess: (s) => {
            toast(t('studentForm.created', { name: s.full_name }), { tone: 'success' })
            onClose()
          },
          onError: (err) => setError(errorInfo(err)),
        },
      )
      return
    }
    const body = {
      ...(name.trim() !== student.full_name ? { full_name: name.trim() } : {}),
      ...(phoneChanged ? { phone: { country, phone: phone.trim() } } : {}),
    }
    const before = [...initialSchedules].sort((a, b) => a - b).join(',')
    const after = [...picked].sort((a, b) => a - b).join(',')
    const scheduleIds = before !== after ? picked : undefined
    if (Object.keys(body).length === 0 && !scheduleIds) return onClose()
    saveStudent.mutate(
      { id: student.id, body, scheduleIds },
      {
        onSuccess: () => {
          toast(t('saved'), { tone: 'success' })
          onClose()
        },
        onError: (err) => setError(errorInfo(err)),
      },
    )
  }

  const access = student ? accessLine(student, tz) : null
  const hold = student?.status === 'hold'

  return (
    <SidePanel
      open
      onClose={onClose}
      title={student ? t('studentForm.editTitle') : t('studentForm.newTitle')}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button className="flex-1" loading={create.isPending || saveStudent.isPending} onClick={submit}>
            {student ? t('saveChanges') : t('studentForm.create')}
          </Button>
        </>
      }
    >
      <div>
        <Label htmlFor="ns-name">{t('studentForm.name')}</Label>
        <Input
          id="ns-name"
          value={name}
          maxLength={120}
          autoComplete="off"
          placeholder={t('studentForm.namePh')}
          invalid={nameErr}
          aria-describedby={nameErr ? 'ns-name-err' : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        <FieldError id="ns-name-err">{nameErr && t('studentForm.err.name')}</FieldError>
      </div>
      <div>
        <Label htmlFor="ns-phone">{t('studentForm.phone')}</Label>
        <PhoneInput
          id="ns-phone"
          size="md"
          country={country}
          onCountryChange={setCountry}
          value={phone}
          onValueChange={setPhone}
          countryLabel={t('studentForm.country')}
          locale="es"
          invalid={phoneErr}
          describedBy={phoneErr ? 'ns-phone-err' : undefined}
        />
        <FieldError id="ns-phone-err">{phoneErr && t('studentForm.err.phone')}</FieldError>
        {student && phoneChanged && !phoneErr && <FieldHint>{t('studentForm.phoneChangeHint')}</FieldHint>}
      </div>
      <fieldset className="m-0 border-0 p-0">
        <legend className="lbl" style={{ padding: 0 }}>
          {t('studentForm.schedules')}
        </legend>
        {schedules.length === 0 ? (
          <p className="m-0 text-[13px] text-tx3">{t('studentForm.noSchedules')}</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-bd">
            {schedules.map((s, i) => (
              <CheckboxRow
                key={s.id}
                checked={picked.includes(s.id)}
                onChange={(e) => toggle(s.id, e.target.checked)}
                className={i > 0 ? 'border-t border-bd' : undefined}
              >
                {s.name}
              </CheckboxRow>
            ))}
          </div>
        )}
      </fieldset>

      {!student && (
        <div>
          <div className="lbl">{t('studentForm.sms')}</div>
          <div className="rounded-[14px] bg-sf2 p-3">
            <div className="max-w-[250px] rounded-[16px_16px_16px_4px] border border-bd bg-sf px-3 py-2.5 text-[13px] leading-[1.45] text-tx">
              {t('studentForm.smsText', { gym: gymName })}
              <span className="font-semibold text-ac">{t('studentForm.smsLink')}</span>
            </div>
            <div className="mt-2 text-xs leading-[1.4] text-tx3">{t('studentForm.smsHint')}</div>
          </div>
        </div>
      )}

      {student && access && (
        <div className="flex flex-col gap-2 border-t border-bd pt-3.5">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{t('studentForm.access')}</div>
              <div className={access.warn ? 'text-xs text-wtx' : 'text-xs text-tx3'}>{access.text}</div>
              {student.invited_at && (
                <div className="text-xs text-tx3">{t('studentForm.invitedAt', { date: shortDate(student.invited_at, tz) })}</div>
              )}
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={resend.isPending}
              onClick={() =>
                resend.mutate(student.id, { onSuccess: () => toast(t('studentForm.resent'), { tone: 'success' }) })
              }
            >
              {t('studentForm.resend')}
            </Button>
          </div>
          {resend.isError && <Alert tone="danger">{errorText(resend.error)}</Alert>}
        </div>
      )}

      {student && canHold && (
        <div className="flex items-center gap-3 border-t border-bd pt-3">
          <div className="flex-1">
            <div className="text-sm font-semibold">{t('studentForm.hold')}</div>
            <div className="text-xs leading-[1.4] text-tx3">{t('studentForm.holdHint')}</div>
          </div>
          <Switch
            size="lg"
            checked={hold}
            onChange={() => (hold ? onUnhold(student) : onHold(student))}
            label={hold ? t('students.unholdAria', { name: student.full_name }) : t('students.holdAria', { name: student.full_name })}
          />
        </div>
      )}
      <ErrorBox info={error} />
    </SidePanel>
  )
}

export function HoldDialog({ slug, student, onClose }: { slug: string; student: Student; onClose: () => void }): ReactElement {
  const [cancelBookings, setCancelBookings] = useState(false)
  const hold = useHoldStudent(slug)
  const errorText = useAdminErrorText()
  const n = student.upcoming_bookings
  return (
    <Dialog
      open
      onClose={() => !hold.isPending && onClose()}
      title={t('hold.title', { name: student.full_name })}
      closeLabel={t('close')}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={hold.isPending}>
            {t('cancel')}
          </Button>
          <Button
            className="flex-1"
            loading={hold.isPending}
            onClick={() =>
              hold.mutate(
                { id: student.id, cancelFutureBookings: n > 0 && cancelBookings },
                {
                  onSuccess: () => {
                    toast(t('hold.done', { name: student.full_name }))
                    onClose()
                  },
                },
              )
            }
          >
            {t('hold.confirm')}
          </Button>
        </>
      }
    >
      <p className="m-0 text-sm leading-normal text-tx2">{t('hold.text')}</p>
      {n > 0 && (
        <div className="flex flex-col gap-2">
          <Alert tone="warn">{t('hold.bookings', { n })}</Alert>
          <div className="rounded-xl border border-bd">
            <CheckboxRow checked={cancelBookings} onChange={(e) => setCancelBookings(e.target.checked)}>
              {t('hold.cancelBookings', { n })}
            </CheckboxRow>
          </div>
        </div>
      )}
      {hold.isError && <Alert tone="danger">{errorText(hold.error)}</Alert>}
    </Dialog>
  )
}
