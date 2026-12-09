// Estudiantes (AdminStudents / AdminStudentsTeacher / AdminMobileStudents).
import { useEffect, useState, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { Button, Chip, EmptyState, IconButton, IconChevronLeft, IconChevronRight, IconPlus, IconUsers, SearchInput, Select, toast } from '@/ui'
import { AdminPageHeader } from '../AdminLayout'
import { useSchedules, useStudents, useUnholdStudent, type MembershipStatus, type Student } from '../api'
import { LoadState, SplitLayout, useAdmin } from '../common'
import { useAdminErrorText } from '../lib/errors'
import { useIsDesktop } from '../lib/useMediaQuery'
import { HoldDialog, StudentForm } from './StudentForm'
import { StudentsTable } from './StudentsTable'

const PAGE = 50

type Editing = { kind: 'new' } | { kind: 'edit'; student: Student } | null

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

export function StudentsPage(): ReactElement {
  const { membership, slug, tz, isAdmin } = useAdmin()
  const desktop = useIsDesktop()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<MembershipStatus | undefined>(undefined)
  const [scheduleId, setScheduleId] = useState<number | undefined>(undefined)
  const [offset, setOffset] = useState(0)
  const [editing, setEditing] = useState<Editing>(null)
  const [holding, setHolding] = useState<Student | null>(null)
  const q = useDebounced(query.trim(), 250)

  const schedules = useSchedules(slug)
  const students = useStudents(slug, { q: q || undefined, status, schedule_id: scheduleId, limit: PAGE, offset })
  const unhold = useUnholdStudent(slug)
  const errorText = useAdminErrorText()

  useEffect(() => setOffset(0), [q, status, scheduleId])

  const data = students.data
  const rows = data?.students ?? []
  const counts = data?.counts ?? { all: 0, active: 0, hold: 0 }
  const filtered = !!q || status !== undefined || scheduleId !== undefined
  // Keep the edited row in sync with refetched data (hold state, schedules).
  const editingStudent = editing?.kind === 'edit' ? rows.find((s) => s.id === editing.student.id) ?? editing.student : undefined

  const toggleHold = (s: Student): void => {
    if (!isAdmin) return
    if (s.status === 'hold') {
      unhold.mutate(s.id, {
        onSuccess: () => toast(t('students.unholdDone', { name: s.full_name }), { tone: 'success' }),
        onError: (err) => toast(errorText(err), { tone: 'danger' }),
      })
    } else {
      setHolding(s)
    }
  }

  const panel =
    editing && (editing.kind === 'new' || editingStudent) ? (
      <StudentForm
        key={editingStudent ? editingStudent.id : 'new'}
        slug={slug}
        tz={tz}
        gymName={membership.gym.name}
        gymCountry={membership.gym.country}
        canHold={isAdmin}
        schedules={schedules.data ?? []}
        student={editingStudent}
        onClose={() => setEditing(null)}
        onHold={(s) => setHolding(s)}
        onUnhold={toggleHold}
      />
    ) : null

  const chips = (
    <div role="group" aria-label={t('students.filter')} className="flex gap-1.5 overflow-x-auto md:gap-1.5">
      <Chip pressed={status === undefined} onClick={() => setStatus(undefined)}>
        {t('students.filter.all', { n: counts.all })}
      </Chip>
      <Chip pressed={status === 'active'} onClick={() => setStatus('active')}>
        {t('students.filter.active', { n: counts.active })}
      </Chip>
      <Chip pressed={status === 'hold'} onClick={() => setStatus('hold')}>
        {t('students.filter.hold', { n: counts.hold })}
      </Chip>
    </div>
  )

  const body =
    students.isPending || (students.isError && !data) ? (
      <LoadState error={students.error} onRetry={() => void students.refetch()} />
    ) : rows.length === 0 ? (
      filtered ? (
        <EmptyState>{t('students.noMatch')}</EmptyState>
      ) : (
        <EmptyState
          icon={<IconUsers size={28} />}
          title={t('students.empty.title')}
          action={
            <Button icon={<IconPlus size={18} />} onClick={() => setEditing({ kind: 'new' })}>
              {t('students.add')}
            </Button>
          }
        >
          {t('students.empty.text')}
        </EmptyState>
      )
    ) : (
      <StudentsTable
        students={rows}
        tz={tz}
        canHold={isAdmin}
        desktop={desktop}
        selectedId={editingStudent?.id}
        onEdit={(s) => setEditing({ kind: 'edit', student: s })}
        onToggleHold={toggleHold}
      />
    )

  const total = data?.total ?? 0
  const pager =
    total > 0 ? (
      <div className="flex items-center gap-2 border-t border-bd px-4 py-2.5 text-[13px] text-tx3">
        <span className="flex-1">{t('students.showing', { from: offset + 1, to: Math.min(offset + rows.length, total), total })}</span>
        <IconButton
          label={t('students.prevPage')}
          variant="outline"
          size={36}
          disabled={offset === 0}
          className="disabled:text-tx3 disabled:opacity-60"
          onClick={() => setOffset(Math.max(0, offset - PAGE))}
        >
          <IconChevronLeft size={16} />
        </IconButton>
        <IconButton
          label={t('students.nextPage')}
          variant="outline"
          size={36}
          disabled={offset + PAGE >= total}
          className="disabled:text-tx3 disabled:opacity-60"
          onClick={() => setOffset(offset + PAGE)}
        >
          <IconChevronRight size={16} />
        </IconButton>
      </div>
    ) : null

  const scheduleSelect = (schedules.data?.length ?? 0) > 1 && (
    <div className="w-full md:w-[200px]">
      <label htmlFor="st-sched" className="sr-only">
        {t('students.scheduleFilter')}
      </label>
      <Select
        id="st-sched"
        value={scheduleId ?? ''}
        onChange={(e) => setScheduleId(e.target.value ? Number(e.target.value) : undefined)}
      >
        <option value="">{t('students.allSchedules')}</option>
        {schedules.data?.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
    </div>
  )

  return (
    <>
      <AdminPageHeader
        membership={membership}
        title={t('students.title')}
        description={isAdmin ? t('students.intro') : t('students.introTeacher')}
        actions={
          <Button icon={<IconPlus size={18} strokeWidth={2.2} />} onClick={() => setEditing({ kind: 'new' })}>
            {t('students.add')}
          </Button>
        }
        mobileAction={
          <IconButton label={t('students.add')} variant="primary" onClick={() => setEditing({ kind: 'new' })}>
            <IconPlus size={22} strokeWidth={2.2} />
          </IconButton>
        }
      />
      {desktop ? (
        <SplitLayout
          main={
            <section aria-label={t('students.list')} className="overflow-hidden rounded-2xl border border-bd bg-sf">
              <div className="flex flex-wrap items-center gap-2.5 border-b border-bd px-4 py-3.5">
                <SearchInput
                  id="st-search"
                  label={t('students.search')}
                  placeholder={t('students.searchPh')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  wrapperClassName="flex-[1_1_240px] max-w-[320px]"
                />
                {chips}
                <span className="flex-1" />
                {scheduleSelect}
              </div>
              {body}
              {pager}
            </section>
          }
          side={panel}
        />
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <SearchInput
              id="st-search"
              size="lg"
              label={t('students.search')}
              placeholder={t('students.searchPh')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {chips}
            {scheduleSelect}
          </div>
          <div>
            {isAdmin && rows.length > 0 && (
              <div className="flex justify-between px-1 pb-2 text-xs font-semibold text-tx3">
                <span>{t('students.col.student')}</span>
                <span>{t('students.col.hold')}</span>
              </div>
            )}
            <section aria-label={t('students.list')} className="overflow-hidden rounded-2xl border border-bd bg-sf">
              {body}
              {total > PAGE && pager}
            </section>
            <p className="m-0 mx-1 mt-3 text-[13px] leading-[1.45] text-tx3">
              {isAdmin ? t('students.mobileNote') : t('students.introTeacher')}
            </p>
          </div>
          {panel}
        </>
      )}
      {holding && <HoldDialog slug={slug} student={holding} onClose={() => setHolding(null)} />}
    </>
  )
}
