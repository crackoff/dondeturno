// Student queries and mutations (TanStack Query). Booking and cancelling update the cached calendar and
// "Mis turnos" at once and roll back if the server says no; afterwards every student query is refetched
// (an overlap can come from another gym's calendar).
import { useMutation, useQueries, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { api, isApiError } from '@/api/client'
import { apiErrorText } from '@/api/errors'
import { meKey } from '@/api/me'
import type { Me, Membership } from '@/api/types'
import type { Locale, Messages } from '@/i18n/core'
import { getLocale } from '@/i18n/locale'
import { studentCatalog } from '@/i18n/student'
import { toast } from '@/ui'
import { applyBooking, applyToMyBookings, replaceSession } from './booking'
import type { DayKey } from './dates'
import { PhotoDecodeError, resizePhoto } from './photo'
import type { Calendar, CalendarSession, MyBookingList } from './types'

export const studentKeys = {
  all: ['student'] as const,
  gym: (slug: string) => ['student', slug] as const,
  calendars: (slug: string) => ['student', slug, 'calendar'] as const,
  calendar: (slug: string, from: DayKey, to: DayKey) => ['student', slug, 'calendar', from, to] as const,
  myBookings: (slug: string) => ['student', slug, 'my-bookings'] as const,
}

const gymPath = (slug: string): string => `/gyms/${encodeURIComponent(slug)}`

export function fetchCalendar(slug: string, from: DayKey, to: DayKey, signal?: AbortSignal): Promise<Calendar> {
  const q = new URLSearchParams({ from, to })
  return api.get<Calendar>(`${gymPath(slug)}/calendar?${q.toString()}`, { signal })
}

export function fetchMyBookings(slug: string, signal?: AbortSignal): Promise<MyBookingList> {
  return api.get<MyBookingList>(`${gymPath(slug)}/my-bookings?upcoming=true`, { signal })
}

export function useCalendar(slug: string, from: DayKey, to: DayKey): UseQueryResult<Calendar> {
  return useQuery({
    queryKey: studentKeys.calendar(slug, from, to),
    queryFn: ({ signal }) => fetchCalendar(slug, from, to, signal),
  })
}

export function useMyBookings(slug: string, enabled = true): UseQueryResult<MyBookingList> {
  return useQuery({
    queryKey: studentKeys.myBookings(slug),
    queryFn: ({ signal }) => fetchMyBookings(slug, signal),
    enabled,
  })
}

/** Upcoming bookings count per gym for "Tus escuelas" (suspended gyms are skipped). */
export function useBookingCounts(memberships: Membership[], enabled: boolean): Map<string, number> {
  const results = useQueries({
    queries: memberships.map((m) => ({
      queryKey: studentKeys.myBookings(m.gym.slug),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchMyBookings(m.gym.slug, signal),
      enabled: enabled && m.gym.status === 'active',
    })),
  })
  const counts = new Map<string, number>()
  results.forEach((r, i) => {
    const m = memberships[i]
    if (m && r.data) counts.set(m.gym.slug, r.data.bookings.length)
  })
  return counts
}

/** Error text for student actions: the student catalog, then the shared one; overlaps name the other class. */
export function studentErrorText(err: unknown, locale: Locale = getLocale()): string {
  const messages = studentCatalog[locale]
  if (err instanceof PhotoDecodeError) return messages['error.photo_invalid']
  if (isApiError(err, 'booking_overlap')) {
    const other = err.details?.conflict_with as { activity_name?: unknown } | undefined
    if (typeof other?.activity_name === 'string') return messages['error.booking_overlap_with']({ name: other.activity_name })
  }
  return apiErrorText(err, locale, messages as Messages)
}

export interface BookingVars {
  sessionId: number
  /** true: book, false: cancel. */
  book: boolean
  /** The calendar item, when known (adds it to "Mis turnos" right away). */
  session?: CalendarSession
}

type Snapshot = [readonly unknown[], unknown][]

/** Codes after which `/me` may be stale (membership put on hold, gym suspended, access removed). */
const ME_CODES = new Set(['membership_on_hold', 'gym_suspended', 'no_schedule_access', 'gym_not_found'])

export function useBooking(slug: string, gymName: string): UseMutationResult<CalendarSession, Error, BookingVars, { snapshot: Snapshot }> {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ['student', slug, 'booking'],
    mutationFn: ({ sessionId, book }: BookingVars) => {
      const path = `${gymPath(slug)}/sessions/${sessionId}/booking`
      return book ? api.post<CalendarSession>(path) : api.del<CalendarSession>(path)
    },
    onMutate: async ({ sessionId, book, session }) => {
      await qc.cancelQueries({ queryKey: studentKeys.gym(slug) })
      const snapshot: Snapshot = qc.getQueriesData({ queryKey: studentKeys.gym(slug) })
      const now = new Date()
      qc.setQueriesData<Calendar>({ queryKey: studentKeys.calendars(slug) }, (cal) =>
        cal ? applyBooking(cal, sessionId, book, now, gymName) : cal,
      )
      qc.setQueryData<MyBookingList>(studentKeys.myBookings(slug), (list) => (list ? applyToMyBookings(list, sessionId, book, session) : list))
      return { snapshot }
    },
    onError: (err, _vars, ctx) => {
      for (const [key, data] of ctx?.snapshot ?? []) qc.setQueryData(key, data)
      toast(studentErrorText(err), { tone: 'danger' })
      if (isApiError(err) && ME_CODES.has(err.code)) void qc.invalidateQueries({ queryKey: meKey })
    },
    onSuccess: (item) => {
      qc.setQueriesData<Calendar>({ queryKey: studentKeys.calendars(slug) }, (cal) => (cal ? replaceSession(cal, item) : cal))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: studentKeys.all }),
  })
}

/** `PUT /me/photo`: resizes in the browser first, then uploads as multipart. */
export function usePhotoUpload(): UseMutationResult<Me, Error, Blob> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (file: Blob) => {
      const jpeg = await resizePhoto(file)
      const form = new FormData()
      form.append('photo', jpeg, 'photo.jpg')
      return api.put<Me>('/me/photo', form)
    },
    onSuccess: (me) => qc.setQueryData(meKey, me),
  })
}

export function usePhotoDelete(): UseMutationResult<Me, Error, void> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.del<Me>('/me/photo'),
    onSuccess: (me) => qc.setQueryData(meKey, me),
  })
}
