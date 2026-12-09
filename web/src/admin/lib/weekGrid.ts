// Placement of a week's classes on the admin grid (AdminSchedule artboard).
// Columns: one time column, then one or more lanes per day (a day gets as many lanes as it has
// overlapping classes). Rows: 15 minutes each. The grid always shows the full working day (06:00–23:00,
// empty or not) and grows to whole hours around classes outside it, so adding a class never shrinks it.
import { minutesToTime, timeToMinutes, weekDates, type IsoDate } from './dates'

export const ROW_MINUTES = 15
/** Height of one 15-minute row in px (26px per half hour, as in the design). */
export const ROW_PX = 13
/** Click-to-create slots: half an hour (two rows). */
export const SLOT_MINUTES = 30

export interface GridSessionInput {
  id: number
  local_date: IsoDate
  start_local: string
  duration_min: number
}

export interface GridDay {
  date: IsoDate
  /** First grid column of the day (column 1 is the time column). */
  col: number
  lanes: number
}

export interface GridItem<S> {
  session: S
  col: number
  colSpan: number
  row: number
  rowSpan: number
}

export interface GridHour {
  label: string
  row: number
}

export interface WeekGridLayout<S> {
  days: GridDay[]
  items: GridItem<S>[]
  hours: GridHour[]
  /** Number of grid columns, time column included. */
  columns: number
  rows: number
  startMin: number
  /** End of the last row (minutes since midnight). */
  endMin: number
}

interface Placed<S> {
  s: S
  start: number
  end: number
  lane: number
}

export const DEFAULT_START = 6 * 60
export const DEFAULT_END = 23 * 60

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end
}

/** Greedy lane assignment by start time; returns the number of lanes used. */
export function assignLanes<S>(items: Placed<S>[]): number {
  items.sort((a, b) => a.start - b.start || b.end - a.end)
  const laneEnds: number[] = []
  for (const it of items) {
    let lane = laneEnds.findIndex((end) => end <= it.start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(it.end)
    } else {
      laneEnds[lane] = it.end
    }
    it.lane = lane
  }
  return Math.max(1, laneEnds.length)
}

export function layoutWeek<S extends GridSessionInput>(monday: IsoDate, sessions: readonly S[]): WeekGridLayout<S> {
  const dates = weekDates(monday)
  const byDay = new Map<IsoDate, Placed<S>[]>(dates.map((d) => [d, []]))
  let minStart = Infinity
  let maxEnd = -Infinity
  for (const s of sessions) {
    const list = byDay.get(s.local_date)
    if (!list) continue
    const start = timeToMinutes(s.start_local)
    const end = Math.min(start + Math.max(s.duration_min, ROW_MINUTES), 24 * 60)
    list.push({ s, start, end, lane: 0 })
    minStart = Math.min(minStart, start)
    maxEnd = Math.max(maxEnd, end)
  }

  const startMin = Number.isFinite(minStart) ? Math.min(DEFAULT_START, Math.floor(minStart / 60) * 60) : DEFAULT_START
  const endMin = Number.isFinite(maxEnd) ? Math.max(DEFAULT_END, Math.min(24 * 60, Math.ceil(maxEnd / 60) * 60)) : DEFAULT_END
  const rows = (endMin - startMin) / ROW_MINUTES

  const days: GridDay[] = []
  const items: GridItem<S>[] = []
  let col = 2
  for (const date of dates) {
    const placed = byDay.get(date) ?? []
    const lanes = assignLanes(placed)
    days.push({ date, col, lanes })
    for (const p of placed) {
      // Widen a class over the lanes to its right that are free while it runs.
      let span = 1
      while (
        p.lane + span < lanes &&
        !placed.some((o) => o !== p && o.lane === p.lane + span && overlaps(o, p))
      ) {
        span++
      }
      const row = Math.floor((p.start - startMin) / ROW_MINUTES) + 1
      const rowSpan = Math.max(2, Math.ceil((p.end - p.start) / ROW_MINUTES))
      items.push({ session: p.s, col: col + p.lane, colSpan: span, row, rowSpan: Math.min(rowSpan, rows - row + 1) })
    }
    col += lanes
  }

  const hours: GridHour[] = []
  for (let m = startMin; m < endMin; m += 60) {
    hours.push({ label: `${String(m / 60).padStart(2, '0')}:00`, row: (m - startMin) / ROW_MINUTES + 1 })
  }

  return { days, items, hours, columns: col - 1, rows, startMin, endMin }
}

/**
 * Start (minutes since midnight) of the half-hour slot at `offsetY` px from the top of the grid body,
 * clamped to the grid. Used for the hover highlight and click-to-create.
 */
export function slotAt(offsetY: number, layout: Pick<WeekGridLayout<unknown>, 'startMin' | 'endMin'>): number {
  const slotPx = ROW_PX * (SLOT_MINUTES / ROW_MINUTES)
  const i = Math.floor(Math.max(0, offsetY) / slotPx)
  const last = layout.endMin - SLOT_MINUTES
  return Math.min(layout.startMin + i * SLOT_MINUTES, last)
}

/** Moves a slot by `delta` half hours, staying inside the grid (keyboard navigation). */
export function moveSlot(min: number, delta: number, layout: Pick<WeekGridLayout<unknown>, 'startMin' | 'endMin'>): number {
  const next = min + delta * SLOT_MINUTES
  return Math.max(layout.startMin, Math.min(layout.endMin - SLOT_MINUTES, next))
}

/** Rounds a time down to its half hour ("10:40" → 630 = 10:30). */
export function slotOfTime(time: string): number {
  return Math.floor(timeToMinutes(time) / SLOT_MINUTES) * SLOT_MINUTES
}

/** Grid row (1-based) where a slot starts, and its label ("10:30"). */
export function slotPlacement(min: number, layout: Pick<WeekGridLayout<unknown>, 'startMin'>): { row: number; span: number; label: string } {
  return { row: (min - layout.startMin) / ROW_MINUTES + 1, span: SLOT_MINUTES / ROW_MINUTES, label: minutesToTime(min) }
}
