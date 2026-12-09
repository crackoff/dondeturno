import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocalLocale } from '@/i18n/locale'
import { NOW, session } from './fixtures'
import { Agenda, BookingList } from './views'

const TZ = 'America/Montevideo'

function renderAgenda(sessions = [session(1)], status: 'active' | 'hold' = 'active') {
  const onBook = vi.fn()
  const onCancel = vi.fn()
  render(
    <Agenda sessions={sessions} tz={TZ} today="2026-12-08" now={NOW} membershipStatus={status} busy={new Set()} onBook={onBook} onCancel={onCancel} />,
  )
  return { onBook, onCancel }
}

describe('Agenda', () => {
  beforeEach(() => setLocalLocale('es'))

  it('shows the day, times, spots and books', async () => {
    const { onBook } = renderAgenda()
    expect(screen.getByRole('heading', { name: 'Hoy · mar 8 dic' })).toBeInTheDocument()
    expect(screen.getByText('08:00')).toBeInTheDocument()
    expect(screen.getByText('10:00')).toBeInTheDocument()
    expect(screen.getByText('2 h · quedan 4 lugares')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Anotarme en Clase 1, 08:00' }))
    expect(onBook).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }))
  })

  it('booked → tap to cancel', async () => {
    const { onCancel } = renderAgenda([session(1, { booked_by_me: true, bookable: false, spots_left: 3 })])
    await userEvent.click(screen.getByRole('button', { name: 'Reservado. Tocá para cancelar el turno' }))
    expect(onCancel).toHaveBeenCalledWith({ sessionId: 1, name: 'Clase 1', startsAt: '2026-12-08T11:00:00Z', endsAt: '2026-12-08T13:00:00Z' })
  })

  it('full and overlapping classes are disabled; the overlap names the other class', () => {
    renderAgenda([
      session(1, { spots_left: 0, bookable: false }),
      session(2, {
        bookable: false,
        conflict_with: { session_id: 9, activity_name: 'SUP', gym_name: 'Otro club', starts_at: '2026-12-08T12:00:00Z', ends_at: '2026-12-08T14:00:00Z' },
      }),
    ])
    expect(screen.getByRole('button', { name: 'Agotado' })).toBeDisabled()
    expect(screen.getByText('2 h · sin lugares')).toBeInTheDocument()
    expect(screen.getByText('Se superpone con SUP')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No disponible: se superpone con SUP de 09:00 a 11:00' })).toBeDisabled()
  })

  it('on hold every class is locked', () => {
    renderAgenda([session(1, { bookable: false })], 'hold')
    expect(screen.getByRole('button', { name: 'No disponible: tu cuenta está en pausa' })).toBeDisabled()
  })

  it('empty week', () => {
    renderAgenda([])
    expect(screen.getByText(/No hay clases para estos días\./)).toBeInTheDocument()
  })

  it('speaks English', () => {
    setLocalLocale('en')
    renderAgenda([session(1, { spots_left: 1 })])
    expect(screen.getByRole('heading', { name: 'Today · Tue, Dec 8' })).toBeInTheDocument()
    expect(screen.getByText('2 h · 1 spot left')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book Clase 1, 08:00' })).toBeEnabled()
  })
})

describe('BookingList', () => {
  beforeEach(() => setLocalLocale('es'))

  it('lists bookings by day and cancels', async () => {
    const onCancel = vi.fn()
    render(
      <BookingList
        tz={TZ}
        today="2026-12-08"
        now={NOW}
        busy={new Set()}
        onCancel={onCancel}
        bookings={[
          {
            id: 3,
            session_id: 7,
            activity: { id: 1, name: 'Pampero', color: '#F76B15' },
            schedule: { id: 1, name: 'Adultos' },
            starts_at: '2026-12-09T13:00:00Z',
            ends_at: '2026-12-09T14:30:00Z',
            status: 'booked',
            session_status: 'scheduled',
          },
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Mañana · mié 9 dic' })).toBeInTheDocument()
    expect(screen.getByText('1 h 30 min · Adultos')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reservado. Tocá para cancelar el turno' }))
    expect(onCancel).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 7, name: 'Pampero' }))
  })

  it('empty', () => {
    render(<BookingList tz={TZ} today="2026-12-08" now={NOW} busy={new Set()} onCancel={vi.fn()} bookings={[]} />)
    expect(screen.getByText(/Todavía no tenés turnos reservados\./)).toBeInTheDocument()
  })
})
