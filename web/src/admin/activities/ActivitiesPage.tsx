// Actividades (AdminActivities): list with search, edit/create panel with color, defaults, preview, archive.
import { useState, type ReactElement } from 'react'
import { formatDuration } from '@/i18n/format'
import { adminT as t } from '@/i18n/admin'
import { cx } from '@/lib/cx'
import { ColorSwatches, PALETTE, type PaletteKey } from '@/ui/ColorSwatches'
import { Button, EmptyState, IconButton, IconEdit, IconLayers, IconPlus, Input, Label, SearchInput, Select, Switch, Tag, toast } from '@/ui'
import { AdminPageHeader } from '../AdminLayout'
import { useActivities, useDeleteActivity, useSaveActivity, type Activity } from '../api'
import { ErrorBox, FieldError, LoadState, SidePanel, SplitLayout, gridStyle, matches, useAdmin } from '../common'
import { useConfirmFlow, type ConfirmFlow } from '../confirm'
import { endTime } from '../lib/dates'
import { useAdminError, type AdminErrorInfo } from '../lib/errors'
import { useIsDesktop } from '../lib/useMediaQuery'

const COLUMNS = 'minmax(220px, 2.2fr) 1fr 0.7fr 1.8fr 60px'
const DURATIONS = [30, 45, 60, 75, 90, 120, 150, 180, 240]

type Editing = { kind: 'new' } | { kind: 'edit'; id: number } | null

const COLOR_NAMES: Record<PaletteKey, string> = {
  red: t('color.red'),
  orange: t('color.orange'),
  amber: t('color.amber'),
  green: t('color.green'),
  teal: t('color.teal'),
  sky: t('color.sky'),
  blue: t('color.blue'),
  violet: t('color.violet'),
  pink: t('color.pink'),
  gray: t('color.gray'),
}

function colorLabel(key: PaletteKey): string {
  return COLOR_NAMES[key]
}

export function ActivitiesPage(): ReactElement {
  const { membership, slug, tz } = useAdmin()
  const desktop = useIsDesktop()
  const activities = useActivities(slug)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Editing>(null)
  const confirm = useConfirmFlow()

  const all = activities.data ?? []
  const sorted = [...all].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es'))
  const shown = query.trim() ? sorted.filter((a) => matches(a.name, query)) : sorted
  const activeCount = all.filter((a) => a.active).length
  const current = editing?.kind === 'edit' ? all.find((a) => a.id === editing.id) : undefined
  const selectedId = editing?.kind === 'edit' ? editing.id : undefined

  const panel =
    editing && (editing.kind === 'new' || current) ? (
      <ActivityForm
        key={current ? current.id : 'new'}
        slug={slug}
        tz={tz}
        activity={current}
        confirm={confirm}
        onClose={() => setEditing(null)}
        onCreated={(a) => setEditing({ kind: 'edit', id: a.id })}
      />
    ) : null

  const list =
    activities.isPending || activities.isError ? (
      <LoadState error={activities.error} onRetry={() => void activities.refetch()} />
    ) : all.length === 0 ? (
      <EmptyState
        icon={<IconLayers size={28} />}
        title={t('activities.empty.title')}
        action={
          <Button icon={<IconPlus size={18} />} onClick={() => setEditing({ kind: 'new' })}>
            {t('activities.new')}
          </Button>
        }
      >
        {t('activities.empty.text')}
      </EmptyState>
    ) : shown.length === 0 ? (
      <EmptyState>{t('activities.noMatch')}</EmptyState>
    ) : desktop ? (
      <div className="overflow-x-auto">
        <div className="min-w-[620px]">
          <div className="grid h-10 items-center pr-2 pl-4 text-xs font-semibold text-tx3" style={gridStyle(COLUMNS)}>
            <span>{t('activities.col.name')}</span>
            <span>{t('activities.col.duration')}</span>
            <span>{t('activities.col.capacity')}</span>
            <span>{t('activities.col.usedIn')}</span>
            <span />
          </div>
          {shown.map((a) => (
            <div
              key={a.id}
              className={cx('grid items-center border-t border-bd py-1.5 pr-2 pl-4 text-sm', a.id === selectedId && 'bg-acs')}
              style={gridStyle(COLUMNS)}
            >
              <span className={cx('flex min-w-0 items-center gap-3', !a.active && 'opacity-60')}>
                <ActivityTile color={a.color} />
                <span className="truncate font-semibold">{a.name}</span>
                {!a.active && <Tag className="shrink-0">{t('activities.archived')}</Tag>}
              </span>
              <span className="text-tx2">{formatDuration(a.default_duration_min)}</span>
              <span className="text-tx2 tabular-nums">{a.default_capacity}</span>
              <span className="flex min-w-0 flex-wrap gap-1">
                {a.used_in.length === 0 ? <span className="text-tx3">{t('dash')}</span> : a.used_in.map((s) => <Tag key={s.id}>{s.name}</Tag>)}
              </span>
              <IconButton label={t('activities.editAria', { name: a.name })} onClick={() => setEditing({ kind: 'edit', id: a.id })}>
                <IconEdit size={18} />
              </IconButton>
            </div>
          ))}
        </div>
      </div>
    ) : (
      <ul className="m-0 list-none p-0">
        {shown.map((a, i) => (
          <li key={a.id} className={cx(i > 0 && 'border-t border-bd')}>
            <button
              type="button"
              aria-label={t('activities.editAria', { name: a.name })}
              onClick={() => setEditing({ kind: 'edit', id: a.id })}
              className={cx('flex w-full items-center gap-3 border-0 bg-transparent px-3.5 py-2.5 text-left text-tx', !a.active && 'opacity-60')}
            >
              <ActivityTile color={a.color} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{a.name}</span>
                <span className="mt-0.5 block truncate text-[13px] text-tx3">
                  {formatDuration(a.default_duration_min)} · {t('activities.capacityShort', { n: a.default_capacity })}
                  {a.used_in.length > 0 && ` · ${a.used_in.map((s) => s.name).join(', ')}`}
                </span>
              </span>
              {!a.active && <Tag className="shrink-0">{t('activities.archived')}</Tag>}
            </button>
          </li>
        ))}
      </ul>
    )

  return (
    <>
      <AdminPageHeader
        membership={membership}
        title={t('activities.title')}
        description={t('activities.intro')}
        actions={
          <Button icon={<IconPlus size={18} strokeWidth={2.2} />} onClick={() => setEditing({ kind: 'new' })}>
            {t('activities.new')}
          </Button>
        }
        mobileAction={
          <IconButton label={t('activities.new')} variant="primary" onClick={() => setEditing({ kind: 'new' })}>
            <IconPlus size={22} strokeWidth={2.2} />
          </IconButton>
        }
      />
      <SplitLayout
        main={
          <section aria-label={t('activities.list')} className="overflow-hidden rounded-2xl border border-bd bg-sf">
            {all.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 border-b border-bd px-4 py-3.5">
                <SearchInput
                  id="ac-search"
                  label={t('activities.search')}
                  placeholder={t('activities.search')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  wrapperClassName="flex-[0_1_300px]"
                />
                <span className="flex-1" />
                <span className="text-[13px] text-tx3">{t('activities.activeCount', { n: activeCount })}</span>
              </div>
            )}
            {list}
          </section>
        }
        side={panel}
      />
      {confirm.dialog}
    </>
  )
}

function ActivityTile({ color }: { color: string }): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-[10px]"
      style={{ background: `color-mix(in srgb, ${color} 20%, var(--sf))` }}
    >
      <span className="size-3 rounded-[4px]" style={{ background: color }} />
    </span>
  )
}

interface ActivityFormProps {
  slug: string
  tz: string
  activity?: Activity
  confirm: ConfirmFlow
  onClose: () => void
  onCreated: (a: Activity) => void
}

function ActivityForm({ slug, tz, activity, confirm, onClose, onCreated }: ActivityFormProps): ReactElement {
  const [name, setName] = useState(activity?.name ?? '')
  const [color, setColor] = useState(activity?.color.toUpperCase() ?? PALETTE[0].color)
  const [duration, setDuration] = useState(activity?.default_duration_min ?? 60)
  const [capacity, setCapacity] = useState(String(activity?.default_capacity ?? 10))
  const [active, setActive] = useState(activity?.active ?? true)
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<AdminErrorInfo | null>(null)
  const save = useSaveActivity(slug)
  const del = useDeleteActivity(slug)
  const errorInfo = useAdminError(tz)

  const cap = /^\d+$/.test(capacity.trim()) ? Number(capacity) : NaN
  const capOk = cap >= 1 && cap <= 500
  const nameErr = touched && !name.trim()
  const capErr = touched && !capOk
  const durations = DURATIONS.includes(duration) ? DURATIONS : [...DURATIONS, duration].sort((a, b) => a - b)

  const submit = (): void => {
    setTouched(true)
    setError(null)
    if (!name.trim() || !capOk) return
    const values = { name: name.trim(), color, default_duration_min: duration, default_capacity: cap }
    if (!activity) {
      save.mutate(
        { body: values },
        {
          onSuccess: (a) => {
            toast(t('activityForm.created'), { tone: 'success' })
            onCreated(a)
          },
          onError: (err) => setError(errorInfo(err)),
        },
      )
      return
    }
    const body = {
      ...(values.name !== activity.name ? { name: values.name } : {}),
      ...(color !== activity.color.toUpperCase() ? { color } : {}),
      ...(duration !== activity.default_duration_min ? { default_duration_min: duration } : {}),
      ...(cap !== activity.default_capacity ? { default_capacity: cap } : {}),
      ...(active !== activity.active ? { active } : {}),
    }
    if (Object.keys(body).length === 0) return onClose()
    save.mutate(
      { id: activity.id, body },
      {
        onSuccess: () => {
          toast(t('saved'), { tone: 'success' })
          onClose()
        },
        onError: (err) => setError(errorInfo(err)),
      },
    )
  }

  const remove = (): void => {
    if (!activity) return
    confirm.ask({
      title: t('activityDelete.title'),
      message: t('activityDelete.text', { name: activity.name }),
      confirmLabel: t('delete'),
      action: (c) => del.mutateAsync({ id: activity.id, confirm: c }),
      onDone: () => {
        toast(t('activityDelete.done'))
        onClose()
      },
    })
  }

  const previewName = name.trim() || t('activityForm.namePh').replace(/^Ej\.: /, '')
  const previewCap = capOk ? cap : 0

  return (
    <SidePanel
      open
      onClose={onClose}
      title={activity ? t('activityForm.editTitle') : t('activityForm.newTitle')}
      footer={
        <>
          {activity ? (
            <Button variant="danger" onClick={remove}>
              {t('delete')}
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
          )}
          <Button className="flex-1" loading={save.isPending} onClick={submit}>
            {activity ? t('save') : t('activityForm.create')}
          </Button>
        </>
      }
    >
      <div>
        <Label htmlFor="ae-name">{t('activityForm.name')}</Label>
        <Input
          id="ae-name"
          value={name}
          maxLength={80}
          placeholder={t('activityForm.namePh')}
          invalid={nameErr}
          aria-describedby={nameErr ? 'ae-name-err' : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        <FieldError id="ae-name-err">{nameErr && t('activityForm.err.name')}</FieldError>
      </div>
      <ColorSwatches value={color} onChange={setColor} legend={t('activityForm.color')} labelOf={colorLabel} customLabel={t('color.custom')} />
      <div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="ae-dur">{t('activityForm.duration')}</Label>
            <Select id="ae-dur" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              {durations.map((d) => (
                <option key={d} value={d}>
                  {formatDuration(d)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ae-cap">{t('activityForm.capacity')}</Label>
            <Input
              id="ae-cap"
              type="number"
              inputMode="numeric"
              min={1}
              max={500}
              value={capacity}
              invalid={capErr}
              aria-describedby={capErr ? 'ae-cap-err' : undefined}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>
        </div>
        <FieldError id="ae-cap-err">{capErr && t('activityForm.err.capacity')}</FieldError>
        <p className="m-0 mt-2.5 text-xs leading-[1.45] text-tx3">{t('activityForm.defaultsHint')}</p>
      </div>

      <div>
        <div className="lbl">{t('activityForm.preview')}</div>
        <div aria-hidden="true" className="flex items-center gap-3 rounded-[14px] border border-bd bg-bg p-3">
          <div className="w-11 tabular-nums">
            <div className="text-sm font-semibold">10:00</div>
            <div className="text-xs text-tx3">{endTime('10:00', duration)}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-[7px]">
              <span className="size-[9px] shrink-0 rounded-[3px]" style={{ background: color }} />
              <span className="truncate text-sm font-semibold">{previewName}</span>
            </div>
            <div className="mt-0.5 text-xs text-tx3">{t('activityForm.previewSpots', { dur: formatDuration(duration), n: previewCap })}</div>
          </div>
          <span className="flex h-9 items-center rounded-[10px] bg-ac px-3 text-[13px] font-semibold text-acfg">{t('activityForm.previewBook')}</span>
        </div>
      </div>

      {activity && (
        <div className="flex items-center gap-3 border-t border-bd pt-3">
          <div className="flex-1">
            <div className="text-sm font-semibold">{t('activityForm.active')}</div>
            <div className="text-xs leading-[1.4] text-tx3">{t('activityForm.activeHint')}</div>
          </div>
          <Switch checked={active} onChange={setActive} label={t('activityForm.activeAria')} size="lg" tone="accent" />
        </div>
      )}
      <ErrorBox info={error} />
    </SidePanel>
  )
}
