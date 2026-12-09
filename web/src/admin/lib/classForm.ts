// Values of the class form and the request bodies built from them.
// "Cada semana" → template (TemplateCreate / TemplateUpdate); "Una sola vez" → session (SessionCreate / SessionUpdate).
// Creating a weekly class can pick several weekdays: one request with `weekdays`, one template per day (atomic).
// Edits send only the fields that changed against what the server has.
import type { AdminSession, SessionCreate, SessionTemplate, SessionUpdate, TemplateCreate, TemplateUpdate } from '../api'
import { durationBetween, endTime, weekdayOf, type IsoDate } from './dates'

export type Repeat = 'weekly' | 'once'

export interface ClassValues {
  activityId: number | null
  /** Weekday of an existing weekly class (edit). */
  weekday: number
  /** Weekdays of a new weekly class (create: one template per day). */
  weekdays: number[]
  date: IsoDate
  start: string
  end: string
  capacity: string
}

export interface ClassErrors {
  activity?: true
  weekdays?: true
  date?: true
  time?: true
  capacity?: true
}

export function capacityOf(v: ClassValues): number | null {
  if (!/^\d+$/.test(v.capacity.trim())) return null
  const n = Number(v.capacity)
  return n >= 1 && n <= 500 ? n : null
}

/** `creating`: a new class, where "Cada semana" uses the weekday multi-select. */
export function validateClass(v: ClassValues, repeat: Repeat, creating = false): ClassErrors {
  const e: ClassErrors = {}
  if (v.activityId === null) e.activity = true
  if (creating && repeat === 'weekly' && v.weekdays.length === 0) e.weekdays = true
  if (repeat === 'once' && !v.date) e.date = true
  const d = durationBetween(v.start, v.end)
  if (d === null || d < 5 || d > 720) e.time = true
  if (capacityOf(v) === null) e.capacity = true
  return e
}

export function hasErrors(e: ClassErrors): boolean {
  return Object.keys(e).length > 0
}

/** Values of an existing occurrence. */
export function valuesFromSession(s: AdminSession): ClassValues {
  return {
    activityId: s.activity.id,
    weekday: weekdayOf(s.local_date),
    weekdays: [weekdayOf(s.local_date)],
    date: s.local_date,
    start: s.start_local,
    end: s.end_local,
    capacity: String(s.capacity),
  }
}

/** Values of the weekly template, keeping the occurrence's date. */
export function valuesFromTemplate(tpl: SessionTemplate, date: IsoDate): ClassValues {
  return {
    activityId: tpl.activity.id,
    weekday: tpl.weekday,
    weekdays: [tpl.weekday],
    date,
    start: tpl.start_local,
    end: endTime(tpl.start_local, tpl.duration_min),
    capacity: String(tpl.capacity),
  }
}

/** Body for "Agregar clase". Call only after `validateClass` passed. */
export function buildCreate(v: ClassValues, repeat: Repeat, scheduleId: number): { kind: 'template'; body: TemplateCreate } | { kind: 'session'; body: SessionCreate } {
  const common = {
    schedule_id: scheduleId,
    activity_id: v.activityId ?? 0,
    start_local: v.start,
    duration_min: durationBetween(v.start, v.end) ?? 0,
    capacity: capacityOf(v) ?? 0,
  }
  if (repeat === 'weekly') return { kind: 'template', body: { ...common, weekdays: sortedDays(v.weekdays) } }
  return { kind: 'session', body: { ...common, date: v.date } }
}

/** PATCH body for the weekly template: only what differs from it. */
export function templateDiff(v: ClassValues, tpl: SessionTemplate): TemplateUpdate {
  const out: TemplateUpdate = {}
  const duration = durationBetween(v.start, v.end)
  const cap = capacityOf(v)
  if (v.activityId !== null && v.activityId !== tpl.activity.id) out.activity_id = v.activityId
  if (v.weekday !== tpl.weekday) out.weekday = v.weekday
  if (v.start !== tpl.start_local) out.start_local = v.start
  if (duration !== null && duration !== tpl.duration_min) out.duration_min = duration
  if (cap !== null && cap !== tpl.capacity) out.capacity = cap
  return out
}

/** PATCH body for one session: only what differs from it. */
export function sessionDiff(v: ClassValues, s: AdminSession): SessionUpdate {
  const out: SessionUpdate = {}
  const duration = durationBetween(v.start, v.end)
  const cap = capacityOf(v)
  if (v.activityId !== null && v.activityId !== s.activity.id) out.activity_id = v.activityId
  if (v.date && v.date !== s.local_date) out.date = v.date
  if (v.start !== s.start_local) out.start_local = v.start
  if (duration !== null && duration !== s.duration_min) out.duration_min = duration
  if (cap !== null && cap !== s.capacity) out.capacity = cap
  return out
}

/** Distinct weekdays, Monday first. */
export function sortedDays(days: readonly number[]): number[] {
  return [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b)
}

/** Adds or removes a weekday of the multi-select. */
export function toggleDay(days: readonly number[], day: number): number[] {
  return days.includes(day) ? days.filter((d) => d !== day) : sortedDays([...days, day])
}
