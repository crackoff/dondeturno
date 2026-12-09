import { describe, expect, it } from 'vitest'
import type { AdminSession, SessionTemplate } from '../api'
import { buildCreate, sessionDiff, templateDiff, toggleDay, validateClass, valuesFromSession, valuesFromTemplate, type ClassValues } from './classForm'

const activity = { id: 3, name: 'Kayak Surf', color: '#E5484D' }

const tpl: SessionTemplate = {
  id: 7,
  schedule_id: 1,
  activity,
  weekday: 2,
  start_local: '08:00',
  duration_min: 120,
  capacity: 10,
  valid_from: '2026-12-01',
  valid_to: '2027-03-31',
}

const session: AdminSession = {
  id: 55,
  schedule_id: 1,
  template_id: 7,
  activity,
  starts_at: '2026-12-08T11:00:00Z',
  ends_at: '2026-12-08T13:00:00Z',
  local_date: '2026-12-08',
  start_local: '08:00',
  end_local: '10:00',
  duration_min: 120,
  capacity: 10,
  booked_count: 6,
  status: 'scheduled',
  cancel_reason: null,
  overridden: false,
  template: tpl,
}

const values: ClassValues = { activityId: 3, weekday: 2, weekdays: [2], date: '2026-12-08', start: '08:00', end: '10:00', capacity: '10' }

describe('class form', () => {
  it('validates activity, times, capacity and date', () => {
    expect(validateClass(values, 'weekly')).toEqual({})
    expect(validateClass({ ...values, activityId: null, end: '07:00', capacity: '0' }, 'weekly')).toEqual({
      activity: true,
      time: true,
      capacity: true,
    })
    expect(validateClass({ ...values, date: '' }, 'once')).toEqual({ date: true })
    expect(validateClass({ ...values, date: '' }, 'weekly')).toEqual({})
    // A new weekly class needs at least one weekday; edits use the single weekday.
    expect(validateClass({ ...values, weekdays: [] }, 'weekly', true)).toEqual({ weekdays: true })
    expect(validateClass({ ...values, weekdays: [] }, 'weekly')).toEqual({})
    expect(validateClass({ ...values, weekdays: [] }, 'once', true)).toEqual({})
  })

  it('creates one weekly template per selected weekday in one request', () => {
    expect(buildCreate({ ...values, weekdays: [5, 1, 3, 3], start: '18:30', end: '19:30' }, 'weekly', 1)).toEqual({
      kind: 'template',
      body: { schedule_id: 1, activity_id: 3, weekdays: [1, 3, 5], start_local: '18:30', duration_min: 60, capacity: 10 },
    })
    expect(toggleDay([1, 5], 3)).toEqual([1, 3, 5])
    expect(toggleDay([1, 3, 5], 3)).toEqual([1, 5])
  })

  it('builds a template for "Cada semana" and a session for "Una sola vez"', () => {
    expect(buildCreate({ ...values, end: '09:30' }, 'weekly', 1)).toEqual({
      kind: 'template',
      body: { schedule_id: 1, activity_id: 3, weekdays: [2], start_local: '08:00', duration_min: 90, capacity: 10 },
    })
    expect(buildCreate(values, 'once', 1)).toEqual({
      kind: 'session',
      body: { schedule_id: 1, activity_id: 3, date: '2026-12-08', start_local: '08:00', duration_min: 120, capacity: 10 },
    })
  })

  it('sends only changed fields', () => {
    expect(templateDiff(valuesFromTemplate(tpl, '2026-12-08'), tpl)).toEqual({})
    expect(templateDiff({ ...values, weekday: 4, capacity: '12' }, tpl)).toEqual({ weekday: 4, capacity: 12 })
    expect(sessionDiff(valuesFromSession(session), session)).toEqual({})
    expect(sessionDiff({ ...values, date: '2026-12-09', start: '09:00', end: '10:30' }, session)).toEqual({
      date: '2026-12-09',
      start_local: '09:00',
      duration_min: 90,
    })
  })
})
