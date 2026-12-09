import { describe, expect, it } from 'vitest'
import { layoutWeek, moveSlot, slotAt, slotOfTime, slotPlacement } from './weekGrid'

const s = (id: number, local_date: string, start_local: string, duration_min: number) => ({ id, local_date, start_local, duration_min })

// The AdminSchedule artboard week (Mon 7 – Sun 13 Dec 2026).
const week = [
  s(1, '2026-12-08', '08:00', 120), // Mar Kayak Surf
  s(2, '2026-12-08', '09:00', 120), // Mar SUP (overlaps → second lane)
  s(3, '2026-12-09', '09:00', 120), // Mié Láser
  s(4, '2026-12-09', '11:00', 120), // Mié Windsurf
  s(5, '2026-12-12', '09:00', 120), // Sáb SUP (alone → both lanes)
  s(6, '2026-12-12', '11:00', 120), // Sáb Láser (alone → both lanes)
  s(7, '2026-12-12', '14:30', 120), // Sáb Windsurf
  s(8, '2026-12-12', '14:30', 90), // Sáb Pampero
  s(9, '2026-12-12', '16:00', 120), // Sáb Kayak Travesía (reuses Pampero's lane)
  s(10, '2026-12-13', '09:30', 120), // Dom
]

describe('layoutWeek', () => {
  const layout = layoutWeek('2026-12-07', week)
  const item = (id: number) => layout.items.find((i) => i.session.id === id)

  it('gives days with overlapping classes extra lanes (9 day columns, as in the design)', () => {
    expect(layout.days.map((d) => [d.col, d.lanes])).toEqual([
      [2, 1],
      [3, 2],
      [5, 1],
      [6, 1],
      [7, 1],
      [8, 2],
      [10, 1],
    ])
    expect(layout.columns).toBe(10)
  })

  it('places overlapping classes side by side and widens lone ones', () => {
    expect(item(1)).toMatchObject({ col: 3, colSpan: 1 })
    expect(item(2)).toMatchObject({ col: 4, colSpan: 1 })
    expect(item(5)).toMatchObject({ col: 8, colSpan: 2 })
    expect(item(6)).toMatchObject({ col: 8, colSpan: 2 })
    expect(item(7)).toMatchObject({ col: 8, colSpan: 1 })
    expect(item(8)).toMatchObject({ col: 9, colSpan: 1 })
    expect(item(9)).toMatchObject({ col: 9, colSpan: 1 })
  })

  it('maps times to 15-minute rows and always shows 06:00–23:00', () => {
    expect(layout.startMin).toBe(6 * 60)
    expect(layout.endMin).toBe(23 * 60)
    expect(item(1)).toMatchObject({ row: 9, rowSpan: 8 })
    expect(item(10)).toMatchObject({ row: 15, rowSpan: 8 })
    expect(item(8)).toMatchObject({ row: 35, rowSpan: 6 })
    expect(layout.rows).toBe(68)
    expect(layout.hours[0]).toEqual({ label: '06:00', row: 1 })
    expect(layout.hours.at(-1)).toEqual({ label: '22:00', row: 65 })
  })

  it('keeps the same size empty and with one class', () => {
    const empty = layoutWeek('2026-12-07', [s(1, '2026-12-20', '10:00', 60)])
    const one = layoutWeek('2026-12-07', [s(1, '2026-12-08', '10:00', 60)])
    expect(empty.items).toHaveLength(0)
    expect(empty.columns).toBe(8)
    expect(empty.hours[0]?.label).toBe('06:00')
    expect(empty.rows).toBe(68)
    expect(one.rows).toBe(empty.rows)
    expect(one.startMin).toBe(empty.startMin)
  })

  it('grows to whole hours around classes outside 06–23', () => {
    const l = layoutWeek('2026-12-07', [s(1, '2026-12-07', '05:45', 50), s(2, '2026-12-08', '23:00', 45)])
    expect(l.startMin).toBe(5 * 60)
    expect(l.endMin).toBe(24 * 60)
    expect(l.items[0]).toMatchObject({ row: 4, rowSpan: 4 })
    expect(l.rows).toBe(76)
  })
})

describe('half-hour slots', () => {
  const grid = { startMin: 6 * 60, endMin: 23 * 60 }

  it('finds the slot under the pointer (26px per half hour)', () => {
    expect(slotAt(0, grid)).toBe(6 * 60)
    expect(slotAt(25.9, grid)).toBe(6 * 60)
    expect(slotAt(26, grid)).toBe(6 * 60 + 30)
    expect(slotAt(26 * 9 + 13, grid)).toBe(10 * 60 + 30)
    expect(slotAt(-5, grid)).toBe(6 * 60)
    expect(slotAt(10_000, grid)).toBe(22 * 60 + 30)
  })

  it('moves by half hours inside the grid', () => {
    expect(moveSlot(600, 1, grid)).toBe(630)
    expect(moveSlot(600, -2, grid)).toBe(540)
    expect(moveSlot(360, -1, grid)).toBe(360)
    expect(moveSlot(1350, 1, grid)).toBe(1350)
  })

  it('rounds times down to the half hour and places slots on rows', () => {
    expect(slotOfTime('10:40')).toBe(630)
    expect(slotOfTime('10:00')).toBe(600)
    expect(slotPlacement(630, grid)).toEqual({ row: 19, span: 2, label: '10:30' })
  })
})
