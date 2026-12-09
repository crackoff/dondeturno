import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AdminSession } from '../api'
import { layoutWeek } from '../lib/weekGrid'
import { WeekGrid } from './WeekGrid'

const layout = layoutWeek<AdminSession>('2026-12-07', [])
// 26px per half hour from 06:00.
const yOf = (time: string): number => {
  const [h, m] = time.split(':').map(Number)
  return (((h ?? 0) * 60 + (m ?? 0) - 6 * 60) / 30) * 26
}

describe('WeekGrid click to create', () => {
  it('highlights the half-hour slot under the pointer and creates there on click', () => {
    const onCreateAt = vi.fn()
    render(<WeekGrid layout={layout} today="2026-12-08" onPick={() => undefined} onCreateAt={onCreateAt} />)
    const wed = screen.getByRole('button', { name: /^Miércoles 9,/ })

    fireEvent.mouseMove(wed, { clientY: yOf('10:30') + 20 })
    expect(screen.getByTestId('slot-highlight')).toHaveTextContent('10:30')
    expect(wed).toHaveAccessibleName('Miércoles 9, 10:30: agregar clase')

    fireEvent.click(wed, { clientY: yOf('10:30') + 20 })
    expect(onCreateAt).toHaveBeenCalledWith('2026-12-09', '10:30')

    fireEvent.mouseLeave(wed)
    expect(screen.queryByTestId('slot-highlight')).not.toBeInTheDocument()
  })

  it('moves the slot with the keyboard and creates with Enter', async () => {
    const user = userEvent.setup()
    const onCreateAt = vi.fn()
    render(<WeekGrid layout={layout} today="2026-12-08" onPick={() => undefined} onCreateAt={onCreateAt} />)
    await user.tab()
    expect(screen.getByRole('button', { name: 'Lunes 7, 09:00: agregar clase' })).toHaveFocus()

    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}')
    expect(screen.getByTestId('slot-highlight')).toHaveTextContent('09:30')
    await user.keyboard('{ArrowRight}')
    const tue = screen.getByRole('button', { name: 'Martes 8, 09:30: agregar clase' })
    expect(tue).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onCreateAt).toHaveBeenCalledWith('2026-12-08', '09:30')
  })

  it('picks a class instead of creating when a class is clicked', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    const onCreateAt = vi.fn()
    const s = {
      id: 1,
      schedule_id: 1,
      template_id: null,
      activity: { id: 1, name: 'SUP', color: '#46A758' },
      starts_at: '2026-12-08T13:00:00Z',
      ends_at: '2026-12-08T14:00:00Z',
      local_date: '2026-12-08',
      start_local: '10:00',
      end_local: '11:00',
      duration_min: 60,
      capacity: 8,
      booked_count: 2,
      status: 'scheduled',
      cancel_reason: null,
      overridden: false,
      template: null,
    } as AdminSession
    render(<WeekGrid layout={layoutWeek('2026-12-07', [s])} today="2026-12-08" onPick={onPick} onCreateAt={onCreateAt} />)
    await user.click(screen.getByRole('button', { name: /^SUP, Martes/ }))
    expect(onPick).toHaveBeenCalledWith(s)
    expect(onCreateAt).not.toHaveBeenCalled()
  })
})
