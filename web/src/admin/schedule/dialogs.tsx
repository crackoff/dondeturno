// A booked student row ("Anotados") and "Cancelar esta fecha".
import { useState, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { formatPhone, whatsAppUrl } from '@/lib/phone'
import { Alert, Avatar, Button, Dialog, IconWhatsApp, Label, StatusPill, Textarea, toast } from '@/ui'
import { useCancelSession, type AdminSession, type RosterEntry } from '../api'
import { dateShort } from '../lib/dates'
import { useAdminErrorText } from '../lib/errors'

/**
 * One booked student: name, phone (tap to call) and a WhatsApp button, so staff can reach
 * someone who is late without leaving the schedule.
 */
export function RosterRow({ entry, size = 36 }: { entry: RosterEntry; size?: number }): ReactElement {
  const hold = entry.membership_status === 'hold'
  const whatsApp = t('roster.whatsapp', { name: entry.full_name })
  return (
    <div className="flex min-h-12 items-center gap-2.5 py-1">
      <Avatar name={entry.full_name} photoUrl={entry.photo_url} size={size} tone={hold ? 'warn' : 'neutral'} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold">{entry.full_name}</span>
          {hold && <StatusPill tone="warn">{t('roster.hold')}</StatusPill>}
        </span>
        <a href={`tel:${entry.phone}`} className="block w-fit text-[13px] text-tx2 tabular-nums no-underline hover:text-ac">
          {formatPhone(entry.phone)}
        </a>
      </span>
      <a
        href={whatsAppUrl(entry.phone)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={whatsApp}
        title={whatsApp}
        className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-bd text-[#1DAA61] no-underline hover:bg-sf2"
      >
        <IconWhatsApp size={20} />
      </a>
    </div>
  )
}

export function CancelClassDialog({
  slug,
  session,
  onClose,
  onDone,
}: {
  slug: string
  session: AdminSession
  onClose: () => void
  onDone?: () => void
}): ReactElement {
  const [reason, setReason] = useState('')
  const cancel = useCancelSession(slug)
  const errorText = useAdminErrorText()
  const date = dateShort(session.local_date)
  const submit = (): void => {
    cancel.mutate(
      { id: session.id, reason: reason.trim() || undefined },
      {
        onSuccess: () => {
          toast(t('cancelClass.done'))
          onClose()
          onDone?.()
        },
      },
    )
  }
  return (
    <Dialog
      open
      onClose={() => !cancel.isPending && onClose()}
      title={t('cancelClass.title')}
      closeLabel={t('close')}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={cancel.isPending}>
            {t('cancelClass.keep')}
          </Button>
          <Button variant="danger" className="flex-1 bg-dbg" loading={cancel.isPending} onClick={submit}>
            {t('cancelClass.confirm')}
          </Button>
        </>
      }
    >
      <p className="m-0 text-sm leading-normal text-tx2">{t('cancelClass.text', { name: session.activity.name, date })}</p>
      {session.booked_count > 0 ? (
        <Alert tone="warn">{t('cancelClass.bookings', { n: session.booked_count })}</Alert>
      ) : (
        <p className="m-0 text-sm text-tx3">{t('cancelClass.bookings', { n: 0 })}</p>
      )}
      <div>
        <Label htmlFor="cancel-reason">{t('cancelClass.reason')}</Label>
        <Textarea
          id="cancel-reason"
          value={reason}
          maxLength={200}
          rows={2}
          className="min-h-16"
          placeholder={t('cancelClass.reasonPh')}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      {cancel.isError && <Alert tone="danger">{errorText(cancel.error)}</Alert>}
    </Dialog>
  )
}
