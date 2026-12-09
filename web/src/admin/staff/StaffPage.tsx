// Equipo (no artboard; same language as Estudiantes): admins and teachers of the gym. Admin only.
import { useState, type ReactElement } from 'react'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { formatPhone, isCountryCode, type CountryCode } from '@/lib/phone'
import { Avatar, Button, EmptyState, FieldHint, IconButton, IconEdit, IconPlus, Input, Label, PhoneInput, Segmented, StatusPill, Tag, toast } from '@/ui'
import { AdminPageHeader } from '../AdminLayout'
import { useCreateStaff, useDeleteStaff, useStaff, useUpdateStaff, type StaffMember, type StaffRole } from '../api'
import { ErrorBox, FieldError, LoadState, SidePanel, SplitLayout, gridStyle, useAdmin } from '../common'
import { useConfirmFlow, type ConfirmFlow } from '../confirm'
import { useAdminError, type AdminErrorInfo } from '../lib/errors'
import { useIsDesktop } from '../lib/useMediaQuery'
import { shortDate } from '../students/StudentsTable'

const COLUMNS = 'minmax(230px, 2.4fr) 1.4fr 1fr 60px'

type Editing = { kind: 'new' } | { kind: 'edit'; id: number } | null

function roleText(role: StaffRole): string {
  return role === 'admin' ? t('staffForm.roleAdmin') : t('staffForm.roleTeacher')
}

function accessText(m: StaffMember, tz: string): { text: string; warn: boolean } {
  if (!m.first_login_at) return { text: t('students.notYet'), warn: true }
  if (m.last_login_at) return { text: t('students.lastLogin', { date: shortDate(m.last_login_at, tz) }), warn: false }
  return { text: t('students.signedIn'), warn: false }
}

export function StaffPage(): ReactElement {
  const { membership, slug, tz } = useAdmin()
  const desktop = useIsDesktop()
  const staff = useStaff(slug)
  const [editing, setEditing] = useState<Editing>(null)
  const confirm = useConfirmFlow()

  const list = [...(staff.data ?? [])].sort(
    (a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || a.full_name.localeCompare(b.full_name, 'es'),
  )
  const current = editing?.kind === 'edit' ? list.find((m) => m.id === editing.id) : undefined

  const panel =
    editing && (editing.kind === 'new' || current) ? (
      <StaffForm
        key={current ? current.id : 'new'}
        slug={slug}
        tz={tz}
        gymCountry={membership.gym.country}
        member={current}
        confirm={confirm}
        onClose={() => setEditing(null)}
      />
    ) : null

  const body =
    staff.isPending || staff.isError ? (
      <LoadState error={staff.error} onRetry={() => void staff.refetch()} />
    ) : list.length === 0 ? (
      <EmptyState>{t('staff.empty')}</EmptyState>
    ) : desktop ? (
      <div className="overflow-x-auto">
        <div className="min-w-[620px]">
          <div className="grid h-10 items-center gap-3 pr-2 pl-4 text-xs font-semibold text-tx3" style={gridStyle(COLUMNS)}>
            <span>{t('staff.col.person')}</span>
            <span>{t('staff.col.phone')}</span>
            <span>{t('staff.col.role')}</span>
            <span />
          </div>
          {list.map((m) => {
            const access = accessText(m, tz)
            return (
              <div
                key={m.id}
                className={cx('grid items-center gap-3 border-t border-bd py-1.5 pr-2 pl-4 text-sm', m.id === current?.id && 'bg-acs')}
                style={gridStyle(COLUMNS)}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar name={m.full_name} photoUrl={m.photo_url} size={36} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold">{m.full_name}</span>
                      {m.is_me && <Tag className="shrink-0">{t('staff.me')}</Tag>}
                    </span>
                    <span className={cx('block truncate text-xs', access.warn ? 'text-wtx' : 'text-tx3')}>{access.text}</span>
                  </span>
                </span>
                <span className="whitespace-nowrap text-tx2 tabular-nums">{formatPhone(m.phone)}</span>
                <span>
                  <StatusPill tone={m.role === 'admin' ? 'ok' : 'neutral'}>{roleText(m.role)}</StatusPill>
                </span>
                <IconButton label={t('staff.editAria', { name: m.full_name })} onClick={() => setEditing({ kind: 'edit', id: m.id })}>
                  <IconEdit size={18} />
                </IconButton>
              </div>
            )
          })}
        </div>
      </div>
    ) : (
      <ul className="m-0 list-none p-0">
        {list.map((m, i) => (
          <li key={m.id} className={cx(i > 0 && 'border-t border-bd')}>
            <button
              type="button"
              aria-label={t('staff.editAria', { name: m.full_name })}
              onClick={() => setEditing({ kind: 'edit', id: m.id })}
              className="flex w-full items-center gap-3 border-0 bg-transparent py-2.5 pr-3 pl-3.5 text-left text-tx"
            >
              <Avatar name={m.full_name} photoUrl={m.photo_url} size={38} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-[15px] font-semibold">{m.full_name}</span>
                  {m.is_me && <Tag className="shrink-0">{t('staff.me')}</Tag>}
                </span>
                <span className="mt-0.5 block truncate text-[13px] text-tx3 tabular-nums">{formatPhone(m.phone)}</span>
              </span>
              <StatusPill tone={m.role === 'admin' ? 'ok' : 'neutral'}>{roleText(m.role)}</StatusPill>
            </button>
          </li>
        ))}
      </ul>
    )

  return (
    <>
      <AdminPageHeader
        membership={membership}
        title={t('staff.title')}
        description={t('staff.intro')}
        actions={
          <Button icon={<IconPlus size={18} strokeWidth={2.2} />} onClick={() => setEditing({ kind: 'new' })}>
            {t('staff.add')}
          </Button>
        }
        mobileAction={
          <IconButton label={t('staff.add')} variant="primary" onClick={() => setEditing({ kind: 'new' })}>
            <IconPlus size={22} strokeWidth={2.2} />
          </IconButton>
        }
      />
      <SplitLayout
        main={
          <section aria-label={t('staff.list')} className="overflow-hidden rounded-2xl border border-bd bg-sf">
            {body}
          </section>
        }
        side={panel}
      />
      {!desktop && <p className="m-0 mx-1 -mt-2 text-[13px] leading-[1.45] text-tx3">{t('staff.intro')}</p>}
      {confirm.dialog}
    </>
  )
}

interface StaffFormProps {
  slug: string
  tz: string
  gymCountry: string
  member?: StaffMember
  confirm: ConfirmFlow
  onClose: () => void
}

function StaffForm({ slug, tz, gymCountry, member, confirm, onClose }: StaffFormProps): ReactElement {
  const [name, setName] = useState(member?.full_name ?? '')
  const [country, setCountry] = useState<CountryCode>(isCountryCode(gymCountry) ? gymCountry : 'UY')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<StaffRole>(member?.role ?? 'teacher')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<AdminErrorInfo | null>(null)
  const create = useCreateStaff(slug)
  const update = useUpdateStaff(slug)
  const remove = useDeleteStaff(slug)
  const errorInfo = useAdminError(tz)

  const nameErr = touched && !name.trim()
  const phoneErr = touched && !member && !phone.trim()

  const submit = (): void => {
    setTouched(true)
    setError(null)
    if (!name.trim() || (!member && !phone.trim())) return
    if (!member) {
      create.mutate(
        { full_name: name.trim(), phone: { country, phone: phone.trim() }, role },
        {
          onSuccess: (m) => {
            toast(t('staffForm.created', { name: m.full_name }), { tone: 'success' })
            onClose()
          },
          onError: (err) => setError(errorInfo(err)),
        },
      )
      return
    }
    const body = {
      ...(name.trim() !== member.full_name ? { full_name: name.trim() } : {}),
      ...(role !== member.role ? { role } : {}),
    }
    if (Object.keys(body).length === 0) return onClose()
    update.mutate(
      { id: member.id, body },
      {
        onSuccess: () => {
          toast(t('saved'), { tone: 'success' })
          onClose()
        },
        onError: (err) => setError(errorInfo(err)),
      },
    )
  }

  const askRemove = (): void => {
    if (!member) return
    confirm.ask({
      title: t('staffRemove.title'),
      message: member.is_me ? t('staffRemove.textMe') : t('staffRemove.text', { name: member.full_name }),
      confirmLabel: t('staffRemove.confirm'),
      action: () => remove.mutateAsync(member.id),
      onDone: () => {
        toast(t('staffRemove.done'))
        onClose()
        // Removing myself: my membership is gone, so reload the session.
        if (member.is_me) window.location.assign('/')
      },
    })
  }

  return (
    <SidePanel
      open
      onClose={onClose}
      title={member ? t('staffForm.editTitle') : t('staffForm.newTitle')}
      footer={
        <>
          {member ? (
            <Button variant="danger" onClick={askRemove}>
              {t('staffForm.remove')}
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
          )}
          <Button className="flex-1" loading={create.isPending || update.isPending} onClick={submit}>
            {member ? t('saveChanges') : t('staffForm.create')}
          </Button>
        </>
      }
    >
      <div>
        <Label htmlFor="sf-name">{t('staffForm.name')}</Label>
        <Input
          id="sf-name"
          value={name}
          maxLength={120}
          autoComplete="off"
          placeholder={t('staffForm.namePh')}
          invalid={nameErr}
          aria-describedby={nameErr ? 'sf-name-err' : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        <FieldError id="sf-name-err">{nameErr && t('staffForm.err.name')}</FieldError>
      </div>
      <div>
        <Label htmlFor="sf-phone">{t('staffForm.phone')}</Label>
        {member ? (
          <Input id="sf-phone" value={formatPhone(member.phone)} disabled className="tabular-nums" />
        ) : (
          <>
            <PhoneInput
              id="sf-phone"
              size="md"
              country={country}
              onCountryChange={setCountry}
              value={phone}
              onValueChange={setPhone}
              countryLabel={t('studentForm.country')}
              locale="es"
              invalid={phoneErr}
              describedBy={phoneErr ? 'sf-phone-err' : 'sf-phone-hint'}
            />
            {phoneErr ? (
              <FieldError id="sf-phone-err">{t('staffForm.err.phone')}</FieldError>
            ) : (
              <FieldHint id="sf-phone-hint">{t('staffForm.phoneHint')}</FieldHint>
            )}
          </>
        )}
      </div>
      <fieldset className="m-0 border-0 p-0">
        <legend className="lbl" style={{ padding: 0 }}>
          {t('staffForm.role')}
        </legend>
        <Segmented<StaffRole>
          label={t('staffForm.role')}
          value={role}
          onChange={setRole}
          options={[
            { value: 'admin', label: t('staffForm.roleAdmin') },
            { value: 'teacher', label: t('staffForm.roleTeacher') },
          ]}
        />
        <FieldHint>{role === 'admin' ? t('staffForm.roleAdminHint') : t('staffForm.roleTeacherHint')}</FieldHint>
      </fieldset>
      <ErrorBox info={error} />
    </SidePanel>
  )
}
