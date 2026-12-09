// A booked student in the schedule shows the phone and a WhatsApp button, so staff can reach a late student.
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { RosterEntry } from '../api'
import { RosterRow } from './dialogs'

const entry: RosterEntry = {
  booking_id: 7,
  membership_id: 3,
  full_name: 'Ana Torres',
  phone: '+59899123401',
  photo_url: null,
  booked_at: '2026-12-08T12:00:00Z',
  membership_status: 'active',
}

describe('RosterRow', () => {
  it('shows the phone to call and a WhatsApp chat link', () => {
    render(<RosterRow entry={entry} />)
    expect(screen.getByText('Ana Torres')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '+598 99 123 401' })).toHaveAttribute('href', 'tel:+59899123401')
    const wa = screen.getByRole('link', { name: 'Escribir a Ana Torres por WhatsApp' })
    expect(wa).toHaveAttribute('href', 'https://wa.me/59899123401')
    expect(wa).toHaveAttribute('target', '_blank')
  })

  it('marks a student on hold', () => {
    render(<RosterRow entry={{ ...entry, membership_status: 'hold' }} />)
    expect(screen.getByText('En pausa')).toBeInTheDocument()
  })
})
