// Roster of a session ("Anotados") and "Cancelar esta fecha".
import { useState, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { formatPhone } from '@/lib/phone'
import { Alert, Avatar, Button, Dialog, Label, StatusPill, Textarea, toast } from '@/ui'
import { useCancelSession, useRoster, type AdminSession, type RosterEntry } from '../api'
import { LoadState } from '../common'
import { dateShort } from '../lib/dates'
import { useAdminErrorText } from '../lib/errors'

export function RosterRow({ entry, size = 28 }: { entry: RosterEntry; size?: number }): ReactElement {
  const hold = entry.membership_status === 'hold'
  return (
    <div className="flex min-h-9 items-center gap-2.5">
      <Avatar name={entry.full_name} photoUrl={entry.photo_url} size={size} tone={hold ? 'warn' : 'neutral'} />
      <span className="min-w-0 flex-1 truncate text-sm">{entry.full_name}</span>
      {hold && <StatusPill tone="warn">{t('roster.hold')}</StatusPill>}
    </div>
  )
}

export function RosterDialog({ slug, session, onClose }: { slug: string; session: AdminSession; onClose: () => void }): ReactElement {
  const roster = useRoster(slug, session.id)
  const list = roster.data?.students ?? []
  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      closeLabel={t('close')}
      title={
        <>
          {t('roster.title', { name: session.activity.name, date: dateShort(session.local_date) })}
          <span className="mt-0.5 block font-sans text-[13px] font-normal text-tx3">
            {session.start_local}–{session.end_local} · {t('roster.count', { n: session.booked_count, cap: session.capacity })}
          </span>
        </>
      }
    >
      {roster.isPending || roster.isError ? (
        <LoadState error={roster.error} onRetry={() => void roster.refetch()} className="py-8" />
      ) : list.length === 0 ? (
        <p className="m-0 text-sm text-tx3">{t('classForm.rosterEmpty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {list.map((e) => (
            <li key={e.booking_id} className="flex items-center gap-3 border-t border-bd py-2 first:border-t-0">
              <Avatar name={e.full_name} photoUrl={e.photo_url} size={36} tone={e.membership_status === 'hold' ? 'warn' : 'neutral'} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{e.full_name}</span>
                <span className="block text-xs text-tx3 tabular-nums">{formatPhone(e.phone)}</span>
              </span>
              {e.membership_status === 'hold' && <StatusPill tone="warn">{t('roster.hold')}</StatusPill>}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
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
