import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'
import { setLocalLocale } from '@/i18n/locale'
import { studentErrorText, studentKeys, useBooking } from './api'
import { calendar, session } from './fixtures'
import type { Calendar, MyBookingList } from './types'

const SLUG = 'nautico-ribera'
const calKey = studentKeys.calendar(SLUG, '2026-12-07', '2026-12-13')
const mineKey = studentKeys.myBookings(SLUG)

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } })
  const future = { starts_at: '2099-12-08T11:00:00Z', ends_at: '2099-12-08T13:00:00Z' }
  qc.setQueryData<Calendar>(calKey, calendar([session(1, future), session(2, { ...future, starts_at: '2099-12-08T12:00:00Z', ends_at: '2099-12-08T14:00:00Z' })]))
  qc.setQueryData<MyBookingList>(mineKey, { bookings: [] })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  const hook = renderHook(() => useBooking(SLUG, 'Náutico Ribera'), { wrapper })
  return { qc, hook }
}

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('useBooking', () => {
  it('updates the cache at once and keeps the server answer', async () => {
    const res = deferred<Response>()
    const fetchMock = vi.fn((url: string) => (url.includes('/booking') ? res.promise : new Promise<Response>(() => undefined)))
    vi.stubGlobal('fetch', fetchMock)
    const { qc, hook } = setup()
    const s1 = qc.getQueryData<Calendar>(calKey)?.sessions[0]

    act(() => hook.result.current.mutate({ sessionId: 1, book: true, session: s1 }))

    await waitFor(() => expect(qc.getQueryData<Calendar>(calKey)?.sessions[0]?.booked_by_me).toBe(true))
    const cal = qc.getQueryData<Calendar>(calKey)
    expect(cal?.sessions[0]?.spots_left).toBe(3)
    expect(cal?.sessions[1]?.conflict_with?.activity_name).toBe('Clase 1')
    expect(qc.getQueryData<MyBookingList>(mineKey)?.bookings.map((b) => b.session_id)).toEqual([1])
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/gyms/nautico-ribera/sessions/1/booking', expect.objectContaining({ method: 'POST' }))

    res.resolve(json(201, { ...s1, booked_by_me: true, spots_left: 1, bookable: false }))
    await waitFor(() => expect(hook.result.current.isSuccess).toBe(true))
    expect(qc.getQueryData<Calendar>(calKey)?.sessions[0]?.spots_left).toBe(1)
  })

  it('rolls back and explains the error', async () => {
    setLocalLocale('es')
    const res = deferred<Response>()
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.includes('/booking') ? res.promise : new Promise<Response>(() => undefined))))
    const { qc, hook } = setup()
    const before = qc.getQueryData<Calendar>(calKey)

    act(() => hook.result.current.mutate({ sessionId: 1, book: true }))
    await waitFor(() => expect(qc.getQueryData<Calendar>(calKey)?.sessions[0]?.booked_by_me).toBe(true))

    res.resolve(json(409, { error: { code: 'session_full', message: 'full' } }))
    await waitFor(() => expect(hook.result.current.isError).toBe(true))
    expect(qc.getQueryData<Calendar>(calKey)).toEqual(before)
    expect(qc.getQueryData<MyBookingList>(mineKey)).toEqual({ bookings: [] })
    expect(studentErrorText(hook.result.current.error, 'es')).toBe('No quedan lugares en esta clase.')
  })

  it('cancels with DELETE and removes it from "Mis turnos"', async () => {
    const res = deferred<Response>()
    const fetchMock = vi.fn((url: string) => (url.includes('/booking') ? res.promise : new Promise<Response>(() => undefined)))
    vi.stubGlobal('fetch', fetchMock)
    const { qc, hook } = setup()
    qc.setQueryData<Calendar>(calKey, (cal) => cal && { ...cal, sessions: cal.sessions.map((s) => (s.id === 1 ? { ...s, booked_by_me: true, bookable: false } : s)) })
    qc.setQueryData<MyBookingList>(mineKey, {
      bookings: [{ id: 5, session_id: 1, activity: { id: 1, name: 'Clase 1', color: '#000000' }, schedule: { id: 1, name: 'A' }, starts_at: '2099-12-08T11:00:00Z', ends_at: '2099-12-08T13:00:00Z', status: 'booked', session_status: 'scheduled' }],
    })

    act(() => hook.result.current.mutate({ sessionId: 1, book: false }))
    await waitFor(() => expect(qc.getQueryData<MyBookingList>(mineKey)?.bookings).toEqual([]))
    expect(qc.getQueryData<Calendar>(calKey)?.sessions[0]).toMatchObject({ booked_by_me: false, spots_left: 5 })
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/gyms/nautico-ribera/sessions/1/booking', expect.objectContaining({ method: 'DELETE' }))
  })
})

describe('studentErrorText', () => {
  it('names the overlapping class', () => {
    const err = new ApiError(409, 'booking_overlap', 'x', { conflict_with: { activity_name: 'SUP' } })
    expect(studentErrorText(err, 'es')).toBe('Ya tenés SUP a esa hora.')
    expect(studentErrorText(err, 'en')).toBe('You already have SUP at that time.')
  })

  it('falls back to the shared catalog', () => {
    expect(studentErrorText(new ApiError(0, 'network'), 'es')).toBe('Sin conexión. Revisá tu internet y probá de nuevo.')
    expect(studentErrorText(new ApiError(429, 'rate_limited'), 'es')).toBe('Demasiados intentos. Esperá unos minutos.')
  })
})
