// Horarios (AdminSchedule / AdminMobileSchedule): schedule tabs or picker, week navigation, grid (desktop)
// or day list (phones), publish. Class form, roster, cancel, delete and schedule CRUD are popups (sheets on
// phones). On the grid a click on an empty half-hour slot opens "Nueva clase" at that day and time.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useState, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import {
  Button,
  CountTag,
  EmptyState,
  IconButton,
  IconCalendar,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconEdit,
  IconPlus,
  Menu,
  MenuItem,
  MenuLabel,
  MenuRadioItem,
  MenuSeparator,
  toast,
} from '@/ui'
import { AdminPageHeader } from '../AdminLayout'
import { useActivities, usePublishSchedule, useScheduleWeek, useSchedules, type AdminSession, type Schedule } from '../api'
import { LoadState, useAdmin } from '../common'
import { useConfirmFlow } from '../confirm'
import { addDays, dateLong, isIsoDate, mondayOf, todayIn, weekLabel, type IsoDate } from '../lib/dates'
import { useAdminErrorText } from '../lib/errors'
import { useIsDesktop } from '../lib/useMediaQuery'
import { layoutWeek } from '../lib/weekGrid'
import { ClassForm, type ClassFormMode } from './ClassForm'
import { CancelClassDialog, RosterDialog } from './dialogs'
import { MobileWeek } from './MobileWeek'
import { ScheduleDialog } from './ScheduleDialog'
import { WeekGrid } from './WeekGrid'

type ScheduleDialogState = { kind: 'new' } | { kind: 'edit'; schedule: Schedule } | null

export function SchedulePage(): ReactElement {
  const { membership, slug, tz } = useAdmin()
  const desktop = useIsDesktop()
  const search = useSearch({ strict: false })
  const navigate = useNavigate()
  const today = todayIn(tz)

  const schedules = useSchedules(slug)
  const activities = useActivities(slug)
  const list = schedules.data ?? []
  const current = list.find((s) => s.id === search.horario) ?? list[0]
  const weekDay = isIsoDate(search.semana) ? search.semana : today
  const monday = mondayOf(weekDay)
  const week = useScheduleWeek(slug, current?.id, monday)
  const sessions = useMemo(() => (week.data && week.data.schedule.id === current?.id ? week.data.sessions : []), [week.data, current?.id])
  const layout = useMemo(() => layoutWeek(monday, sessions), [monday, sessions])

  const [form, setForm] = useState<ClassFormMode | null>(null)
  const [cancelling, setCancelling] = useState<AdminSession | null>(null)
  const [roster, setRoster] = useState<AdminSession | null>(null)
  const [scheduleDialog, setScheduleDialog] = useState<ScheduleDialogState>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [day, setDay] = useState<IsoDate | null>(null)
  const confirm = useConfirmFlow()
  const publish = usePublishSchedule(slug)
  const errorText = useAdminErrorText()

  const selectedDay = day && day >= monday && day <= addDays(monday, 6) ? day : today >= monday && today <= addDays(monday, 6) ? today : monday
  // The open form follows the fresh data after a save (booked count, edited fields).
  const editing = form?.kind === 'edit' ? sessions.find((s) => s.id === form.session.id) ?? form.session : undefined

  const go = (patch: { horario?: number; semana?: string | undefined }): void => {
    setForm(null)
    void navigate({
      to: '/admin/$slug/horarios',
      params: { slug },
      search: { horario: patch.horario ?? current?.id, semana: 'semana' in patch ? patch.semana : search.semana },
      replace: true,
    })
  }

  const doPublish = (s: Schedule): void => {
    confirm.ask({
      title: t('schedule.publishTitle'),
      message: t('schedule.publishText', { name: s.name }),
      confirmLabel: t('schedule.publish'),
      tone: 'primary',
      action: () => publish.mutateAsync(s.id),
      onDone: () => toast(t('schedule.publishedToast'), { tone: 'success' }),
    })
  }

  const addClass = (): void => setForm({ kind: 'create', date: desktop ? (today >= monday && today <= addDays(monday, 6) ? today : monday) : selectedDay })

  const header = (
    <AdminPageHeader
      membership={membership}
      title={t('schedule.title')}
      description={t('schedule.intro')}
      actions={
        <Button variant="secondary" icon={<IconPlus size={18} strokeWidth={2} />} onClick={() => setScheduleDialog({ kind: 'new' })}>
          {t('schedule.new')}
        </Button>
      }
      mobileAction={
        current && (
          <IconButton label={t('schedule.addClass')} variant="primary" onClick={addClass}>
            <IconPlus size={22} strokeWidth={2.2} />
          </IconButton>
        )
      }
    />
  )

  const dialogs = (
    <>
      {scheduleDialog && (
        <ScheduleDialog
          slug={slug}
          tz={tz}
          today={today}
          schedule={scheduleDialog.kind === 'edit' ? scheduleDialog.schedule : undefined}
          confirm={confirm}
          onClose={() => setScheduleDialog(null)}
          onSaved={(s) => {
            setScheduleDialog(null)
            go({ horario: s.id })
          }}
          onDeleted={() => {
            setScheduleDialog(null)
            void navigate({ to: '/admin/$slug/horarios', params: { slug }, search: {}, replace: true })
          }}
        />
      )}
      {cancelling && (
        <CancelClassDialog
          slug={slug}
          session={cancelling}
          onClose={() => setCancelling(null)}
          onDone={() => setForm(null)}
        />
      )}
      {roster && <RosterDialog slug={slug} session={roster} onClose={() => setRoster(null)} />}
      {confirm.dialog}
    </>
  )

  if (schedules.isPending || schedules.isError) {
    return (
      <>
        {header}
        <LoadState error={schedules.error} onRetry={() => void schedules.refetch()} />
        {dialogs}
      </>
    )
  }

  if (!current) {
    return (
      <>
        {header}
        <section className="rounded-2xl border border-bd bg-sf">
          <EmptyState
            icon={<IconCalendar size={28} />}
            title={t('schedule.empty.title')}
            action={
              <Button icon={<IconPlus size={18} />} onClick={() => setScheduleDialog({ kind: 'new' })}>
                {t('schedule.new')}
              </Button>
            }
          >
            {t('schedule.empty.text')}
          </EmptyState>
        </section>
        {dialogs}
      </>
    )
  }

  const range = `${dateLong(current.valid_from)} – ${dateLong(current.valid_to)}`
  const published = current.status === 'published'

  const formDialog =
    form && (form.kind === 'create' || editing) ? (
      <ClassForm
        key={form.kind === 'edit' ? `e${form.session.id}` : `c${form.date}${form.start ?? ''}`}
        slug={slug}
        tz={tz}
        schedule={current}
        activities={activities.data ?? []}
        mode={editing ? { kind: 'edit', session: editing } : form}
        confirm={confirm}
        onClose={() => setForm(null)}
        onCancelDate={(s) => setCancelling(s)}
        onRoster={(s) => setRoster(s)}
      />
    ) : null

  const weekNav = (
    <div className="flex items-center gap-1.5">
      <IconButton label={t('schedule.prevWeek')} variant="outline" size={desktop ? 44 : 36} onClick={() => go({ semana: addDays(monday, -7) })}>
        <IconChevronLeft size={18} />
      </IconButton>
      <IconButton label={t('schedule.nextWeek')} variant="outline" size={desktop ? 44 : 36} onClick={() => go({ semana: addDays(monday, 7) })}>
        <IconChevronRight size={18} />
      </IconButton>
      <h2 className={cx('m-0 font-semibold', desktop ? 'mr-1.5 ml-2 text-lg' : 'ml-1 flex-1 text-base')}>{weekLabel(monday)}</h2>
      <Button variant="outline" size="sm" className="text-tx2" onClick={() => go({ semana: undefined })}>
        {t('schedule.today')}
      </Button>
    </div>
  )

  const status = (
    <span className="flex items-center gap-2 text-[13px] text-tx2">
      <span className="size-2 shrink-0 rounded-full" style={{ background: published ? '#46A758' : 'var(--wsw)' }} />
      {published ? t('schedule.published', { range }) : t('schedule.draft', { range })}
    </span>
  )

  const weekBody = week.isError ? (
    <LoadState error={week.error} onRetry={() => void week.refetch()} className="rounded-2xl border border-bd bg-sf" />
  ) : week.isPending ? (
    <LoadState className="rounded-2xl border border-bd bg-sf" />
  ) : null

  if (!desktop) {
    return (
      <>
        {header}
        <button
          type="button"
          aria-haspopup="menu"
          aria-label={`${t('schedule.picker')}: ${current.name}`}
          onClick={() => setPickerOpen(true)}
          className="flex h-12 w-full items-center gap-2.5 rounded-[14px] border border-bd bg-sf px-3.5 text-left text-tx"
        >
          <IconCalendar size={18} className="text-ac" />
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{current.name}</span>
          <span className="text-[13px] whitespace-nowrap text-tx3">
            {published ? t('schedule.classes', { n: current.class_count }) : t('schedule.draftTag')}
          </span>
          <IconChevronDown size={18} className="text-tx3" />
        </button>
        <Menu
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          closeLabel={t('close')}
          label={t('schedule.picker')}
          className="top-[124px] right-4 left-4 max-h-[calc(100dvh-160px)] overflow-y-auto"
        >
          <MenuLabel>{t('schedule.tabs')}</MenuLabel>
          {list.map((s) => (
            <MenuRadioItem
              key={s.id}
              checked={s.id === current.id}
              title={s.name}
              subtitle={`${t('schedule.classes', { n: s.class_count })}${s.status === 'draft' ? ` · ${t('schedule.draftTag')}` : ''}`}
              onClick={() => {
                setPickerOpen(false)
                setDay(null)
                go({ horario: s.id })
              }}
            />
          ))}
          <MenuSeparator />
          {!published && (
            <MenuItem
              onClick={() => {
                setPickerOpen(false)
                doPublish(current)
              }}
            >
              {t('schedule.publish')}
            </MenuItem>
          )}
          <MenuItem
            icon={<IconEdit size={20} />}
            onClick={() => {
              setPickerOpen(false)
              setScheduleDialog({ kind: 'edit', schedule: current })
            }}
          >
            {t('schedule.editSchedule')}
          </MenuItem>
          <MenuItem
            icon={<IconPlus size={20} />}
            onClick={() => {
              setPickerOpen(false)
              setScheduleDialog({ kind: 'new' })
            }}
          >
            {t('schedule.new')}
          </MenuItem>
        </Menu>
        {weekNav}
        {!published && <p className="m-0 -mt-2 text-[13px] text-wtx">{t('schedule.draftHint')}</p>}
        {weekBody ?? (
          <MobileWeek
            slug={slug}
            monday={monday}
            today={today}
            selectedDay={selectedDay}
            onSelectDay={setDay}
            sessions={sessions}
            onEdit={(s) => setForm({ kind: 'edit', session: s })}
            onCancel={(s) => setCancelling(s)}
            onRoster={(s) => setRoster(s)}
          />
        )}
        {formDialog}
        {dialogs}
      </>
    )
  }

  return (
    <>
      {header}
      <div role="tablist" aria-label={t('schedule.tabs')} className="flex gap-1 overflow-x-auto border-b border-bd">
        {list.map((s) => {
          const on = s.id === current.id
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => go({ horario: s.id })}
              className={cx(
                '-mb-px flex h-[46px] items-center gap-2 border-0 border-b-2 bg-transparent px-3.5 text-sm whitespace-nowrap',
                on ? 'border-ac font-semibold text-tx' : 'border-transparent font-medium text-tx2',
              )}
            >
              {s.name}
              <CountTag active={on}>{s.class_count}</CountTag>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {weekNav}
        <span className="flex-1" />
        {status}
        {!published && (
          <Button variant="secondary" loading={publish.isPending} onClick={() => doPublish(current)}>
            {t('schedule.publish')}
          </Button>
        )}
        <IconButton label={t('schedule.editSchedule')} variant="outline" onClick={() => setScheduleDialog({ kind: 'edit', schedule: current })}>
          <IconEdit size={18} />
        </IconButton>
        <Button icon={<IconPlus size={18} strokeWidth={2.2} />} onClick={addClass}>
          {t('schedule.addClass')}
        </Button>
      </div>
      {publish.isError && <p className="m-0 text-sm text-dng">{errorText(publish.error)}</p>}

      {weekBody ?? (
        <div>
          <WeekGrid
            layout={layout}
            today={today}
            selectedId={form?.kind === 'edit' ? form.session.id : undefined}
            onPick={(s) => setForm({ kind: 'edit', session: s })}
            onCreateAt={(date, start) => setForm({ kind: 'create', date, start })}
          />
          <p className="m-0 mt-3 text-center text-sm text-tx3">
            {sessions.length === 0 ? `${t('schedule.weekEmpty')} ${t('schedule.gridHint')}` : t('schedule.gridHint')}
          </p>
        </div>
      )}
      {formDialog}
      {dialogs}
    </>
  )
}
