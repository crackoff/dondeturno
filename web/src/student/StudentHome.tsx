// Student app (Main, StudentMenu, StudentHold artboards): week calendar with booking, "Turnos" (upcoming
// bookings), and the "Cuenta" menu. The gym comes from `/g/$gymSlug` or, on `/`, the last gym used.
import { useMutationState } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactElement } from 'react'
import { useLogout } from '@/api/auth'
import { useAuthedMe } from '@/api/me'
import type { Me, Membership } from '@/api/types'
import { GymSuspended } from '@/app/screens'
import { dayKey, formatDayShort, formatTimeRange } from '@/i18n/format'
import { useDocumentLang, useLocale } from '@/i18n/locale'
import { useStudentT } from '@/i18n/student'
import { defaultStudentMembership, findStudentMembership, rememberLastGym } from '@/lib/session'
import { Alert, Avatar, Button, Dialog, GlassNav, GlassNavButton, IconCalendar, IconCalendarCheck, MessageScreen, PageScroller, toast } from '@/ui'
import { AccountMenu } from './AccountMenu'
import { studentErrorText, studentKeys, useBooking, useCalendar, useMyBookings, usePhotoDelete, usePhotoUpload, type BookingVars } from './api'
import { addDays, weekDays, weekStart, type DayKey } from './dates'
import { useNow } from './useNow'
import { WeekHeader } from './WeekHeader'
import { Agenda, BookingList, ErrorState, LoadingState, type CancelTarget } from './views'

type View = 'all' | 'mine'

export function StudentHome(): ReactElement {
  const me = useAuthedMe()
  const t = useStudentT()
  const locale = useLocale()
  useDocumentLang(locale)
  const logout = useLogout()
  const { gymSlug } = useParams({ strict: false })
  const membership = gymSlug ? findStudentMembership(me, gymSlug) : defaultStudentMembership(me)
  const slug = membership?.gym.slug

  useEffect(() => {
    if (slug) rememberLastGym(slug)
  }, [slug])

  if (!membership) {
    return (
      <MessageScreen
        title={t('noGyms.title')}
        actions={
          <Button variant="outline" size="lg" block loading={logout.isPending} onClick={() => logout.mutate()}>
            {t('menu.logout')}
          </Button>
        }
      >
        {t('noGyms.text')}
      </MessageScreen>
    )
  }
  if (membership.gym.status === 'suspended') return <GymSuspended membership={membership} locale={locale} />
  return <StudentShell key={membership.id} me={me} membership={membership} />
}

function StudentShell({ me, membership }: { me: Me; membership: Membership }): ReactElement {
  const t = useStudentT()
  const locale = useLocale()
  const gym = membership.gym
  const slug = gym.slug
  const now = useNow()
  const today = dayKey(now, gym.timezone)

  const [view, setView] = useState<View>('all')
  const [menuOpen, setMenuOpen] = useState(false)
  const [selected, setSelected] = useState<DayKey>(today)
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)

  const days = weekDays(selected)
  const from = days[0] ?? selected
  const to = days[6] ?? selected
  const calendar = useCalendar(slug, from, to)
  const myBookings = useMyBookings(slug)
  const booking = useBooking(slug, gym.name)
  const photoUpload = usePhotoUpload()
  const photoDelete = usePhotoDelete()

  const pendingIds = useMutationState({
    filters: { mutationKey: [...studentKeys.gym(slug), 'booking'], status: 'pending' },
    select: (m) => (m.state.variables as BookingVars | undefined)?.sessionId,
  })
  const busy = useMemo(() => new Set(pendingIds.filter((id): id is number => typeof id === 'number')), [pendingIds])

  const tz = calendar.data?.timezone ?? gym.timezone
  const membershipStatus = calendar.data?.membership_status ?? membership.status
  const sessions = calendar.data?.sessions
  const busyDays = useMemo(() => new Set((sessions ?? []).map((s) => dayKey(s.starts_at, tz))), [sessions, tz])
  const visible = useMemo(() => (sessions ?? []).filter((s) => dayKey(s.starts_at, tz) >= selected), [sessions, tz, selected])
  const bookedCount = myBookings.data?.bookings.length ?? 0
  const currentWeek = weekStart(today)
  const canGoBack = from > currentWeek

  const goWeek = (delta: number): void => {
    const start = addDays(from, delta * 7)
    setSelected(start <= today && today <= addDays(start, 6) ? today : start)
  }

  const pickDay = (d: DayKey): void => {
    setSelected(d)
    setView('all')
  }

  const pickPhoto = (): void => {
    setMenuOpen(false)
    photoInput.current?.click()
  }

  const onPhotoChosen = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    photoUpload.mutate(file, {
      onSuccess: () => toast(t('photo.saved'), { tone: 'success' }),
      onError: (err) => toast(studentErrorText(err, locale), { tone: 'danger' }),
    })
  }

  const removePhoto = (): void => {
    setMenuOpen(false)
    photoDelete.mutate(undefined, {
      onSuccess: () => toast(t('photo.removed'), { tone: 'success' }),
      onError: (err) => toast(studentErrorText(err, locale), { tone: 'danger' }),
    })
  }

  const confirmCancel = (): void => {
    if (!cancelTarget) return
    booking.mutate({ sessionId: cancelTarget.sessionId, book: false }, { onSuccess: () => toast(t('cancel.done'), { tone: 'success' }) })
    setCancelTarget(null)
  }

  return (
    <PageScroller>
      <div className="relative mx-auto max-w-[480px]">
        <WeekHeader
          gym={gym}
          days={days}
          selected={selected}
          today={today}
          busyDays={busyDays}
          canGoBack={canGoBack}
          onSelect={pickDay}
          onPrev={() => goWeek(-1)}
          onNext={() => goWeek(1)}
        />

        <main className="px-5 pt-[calc(128px+max(12px,env(safe-area-inset-top)))] pb-[calc(94px+max(22px,env(safe-area-inset-bottom)))]">
          {membershipStatus === 'hold' && (
            <Alert tone="warn" title={t('hold.title')} className="mt-3">
              {t('hold.text')}
            </Alert>
          )}
          {view === 'all' ? (
            calendar.isPending ? (
              <LoadingState label={t('calendar.loading')} />
            ) : calendar.isError ? (
              <ErrorState
                text={t('calendar.error')}
                detail={studentErrorText(calendar.error, locale)}
                retryLabel={t('calendar.retry')}
                onRetry={() => void calendar.refetch()}
              />
            ) : (
              <Agenda
                sessions={visible}
                tz={tz}
                today={today}
                now={now}
                membershipStatus={membershipStatus}
                busy={busy}
                onBook={(s) => booking.mutate({ sessionId: s.id, book: true, session: s })}
                onCancel={setCancelTarget}
              />
            )
          ) : myBookings.isPending ? (
            <LoadingState label={t('bookings.loading')} />
          ) : myBookings.isError ? (
            <ErrorState
              text={t('bookings.error')}
              detail={studentErrorText(myBookings.error, locale)}
              retryLabel={t('calendar.retry')}
              onRetry={() => void myBookings.refetch()}
            />
          ) : (
            <BookingList bookings={myBookings.data.bookings} tz={tz} today={today} now={now} busy={busy} onCancel={setCancelTarget} />
          )}
        </main>

        <GlassNav label={t('nav.aria')}>
          <GlassNavButton
            active={view === 'all' && !menuOpen}
            aria-pressed={view === 'all'}
            icon={<IconCalendar size={22} />}
            label={t('nav.classes')}
            onClick={() => setView('all')}
          />
          <GlassNavButton
            active={view === 'mine' && !menuOpen}
            aria-pressed={view === 'mine'}
            aria-label={t('nav.bookingsAria', { n: bookedCount })}
            icon={<IconCalendarCheck size={22} />}
            label={t('nav.bookings')}
            count={bookedCount}
            onClick={() => setView('mine')}
          />
          <GlassNavButton
            active={menuOpen}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={t('nav.accountAria', { name: membership.full_name })}
            icon={<Avatar name={membership.full_name} photoUrl={me.user.photo_url} size={24} tone="accent" />}
            label={t('nav.account')}
            onClick={() => setMenuOpen((v) => !v)}
          />
        </GlassNav>

        <AccountMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          me={me}
          membership={membership}
          photoBusy={photoUpload.isPending || photoDelete.isPending}
          onPickPhoto={pickPhoto}
          onRemovePhoto={removePhoto}
        />
        <input ref={photoInput} type="file" accept="image/*" hidden onChange={onPhotoChosen} />

        <Dialog
          open={cancelTarget !== null}
          onClose={() => setCancelTarget(null)}
          title={t('cancel.title')}
          closeLabel={t('cancel.close')}
          variant="sheet"
          footer={
            <>
              <Button variant="outline" className="flex-1" onClick={() => setCancelTarget(null)}>
                {t('cancel.keep')}
              </Button>
              <Button variant="danger" className="flex-1" onClick={confirmCancel}>
                {t('cancel.confirm')}
              </Button>
            </>
          }
        >
          {cancelTarget && (
            <p className="m-0 text-[15px] leading-normal text-tx2">
              {t('cancel.text', {
                name: cancelTarget.name,
                when: `${formatDayShort(cancelTarget.startsAt, tz, locale)} · ${formatTimeRange(cancelTarget.startsAt, cancelTarget.endsAt, tz, locale)}`,
              })}
            </p>
          )}
        </Dialog>
      </div>
    </PageScroller>
  )
}
