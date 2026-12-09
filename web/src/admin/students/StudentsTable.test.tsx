import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Student } from '../api'
import { accessLine, StudentsTable } from './StudentsTable'

const student = (over: Partial<Student>): Student => ({
  id: 1,
  user_id: 1,
  full_name: 'Ana Torres',
  phone: '+59899123401',
  photo_url: null,
  status: 'active',
  hold_since: null,
  schedules: [{ id: 1, name: 'Adultos' }],
  upcoming_bookings: 3,
  invited_at: '2026-11-20T12:00:00Z',
  first_login_at: '2026-11-21T12:00:00Z',
  last_login_at: '2026-12-08T12:00:00Z',
  ...over,
})

const rows = [
  student({}),
  student({ id: 2, full_name: 'Carla Ruiz', status: 'hold', hold_since: '2026-12-02T12:00:00Z', upcoming_bookings: 0 }),
  student({ id: 3, full_name: 'Martina Sosa', first_login_at: null, last_login_at: null }),
]

describe('StudentsTable', () => {
  it.each([true, false])('admin sees the hold switches (desktop=%s)', (desktop) => {
    const onToggle = vi.fn()
    render(<StudentsTable students={rows} tz="America/Montevideo" canHold desktop={desktop} onEdit={vi.fn()} onToggleHold={onToggle} />)
    expect(screen.getByRole('switch', { name: 'Poner en pausa a Ana Torres' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('switch', { name: 'Quitar pausa a Carla Ruiz' })).toHaveAttribute('aria-checked', 'true')
    if (desktop) expect(screen.getByText('Pausa')).toBeInTheDocument()
  })

  it.each([true, false])('teacher gets no hold column or switch (desktop=%s)', (desktop) => {
    render(<StudentsTable students={rows} tz="America/Montevideo" canHold={false} desktop={desktop} onEdit={vi.fn()} onToggleHold={vi.fn()} />)
    expect(screen.queryAllByRole('switch')).toHaveLength(0)
    expect(screen.queryByText('Pausa')).not.toBeInTheDocument()
  })

  it('shows status, access line and opens the editor', async () => {
    const user = userEvent.setup()
    const onEdit = vi.fn()
    render(<StudentsTable students={rows} tz="America/Montevideo" canHold desktop onEdit={onEdit} onToggleHold={vi.fn()} />)
    expect(screen.getByText('SMS enviado · todavía no entró')).toBeInTheDocument()
    expect(screen.getByText(/^En pausa · 2 dic/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Editar a Ana Torres' }))
    expect(onEdit).toHaveBeenCalledWith(rows[0])
  })

  it('describes access', () => {
    expect(accessLine(rows[2] as Student, 'America/Montevideo')).toEqual({ text: 'SMS enviado · todavía no entró', warn: true })
    expect(accessLine(rows[0] as Student, 'America/Montevideo').text).toMatch(/^Último ingreso · 8 dic/)
  })
})
