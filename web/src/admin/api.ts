// Admin panel queries and mutations (TanStack Query). Paths follow api/openapi.yaml (`/admin/{slug}/…`).
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { api } from '@/api/client'
import { meKey } from '@/api/me'
import type { Schemas } from '@/api/types'
import { resizePhoto } from '@/student/photo'

export type Activity = Schemas['Activity']
export type ActivityCreate = Schemas['ActivityCreate']
export type ActivityUpdate = Schemas['ActivityUpdate']
export type Schedule = Schemas['Schedule']
export type ScheduleCreate = Schemas['ScheduleCreate']
export type ScheduleUpdate = Schemas['ScheduleUpdate']
export type ScheduleWeek = Schemas['ScheduleWeek']
export type AdminSession = Schemas['AdminSession']
export type SessionTemplate = Schemas['SessionTemplate']
export type TemplateCreate = Schemas['TemplateCreate']
export type TemplateUpdate = Schemas['TemplateUpdate']
export type SessionCreate = Schemas['SessionCreate']
export type SessionUpdate = Schemas['SessionUpdate']
export type Roster = Schemas['Roster']
export type RosterEntry = Schemas['RosterEntry']
export type Student = Schemas['Student']
export type StudentList = Schemas['StudentList']
export type StudentCreate = Schemas['StudentCreate']
export type StudentUpdate = Schemas['StudentUpdate']
export type StaffMember = Schemas['StaffMember']
export type StaffCreate = Schemas['StaffCreate']
export type StaffUpdate = Schemas['StaffUpdate']
export type StaffRole = Schemas['StaffRole']
export type MembershipStatus = Schemas['MembershipStatus']
export type CapacityConflict = Schemas['CapacityConflict']
export type OverlapConflict = Schemas['OverlapConflict']
export type School = Schemas['School']
export type SchoolLogo = Schemas['SchoolLogo']
export type SchoolUpdate = Schemas['SchoolUpdate']

const base = (slug: string): string => `/admin/${encodeURIComponent(slug)}`
const q = (params: Record<string, string | number | boolean | undefined>): string => {
  const s = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') s.set(k, String(v))
  const str = s.toString()
  return str ? `?${str}` : ''
}
const confirmQ = (confirm: boolean): string => (confirm ? '?confirm=true' : '')

export const adminKeys = {
  all: (slug: string) => ['admin', slug] as const,
  activities: (slug: string) => ['admin', slug, 'activities'] as const,
  schedules: (slug: string) => ['admin', slug, 'schedules'] as const,
  weeks: (slug: string) => ['admin', slug, 'week'] as const,
  week: (slug: string, scheduleId: number, start: string) => ['admin', slug, 'week', scheduleId, start] as const,
  rosters: (slug: string) => ['admin', slug, 'roster'] as const,
  roster: (slug: string, sessionId: number) => ['admin', slug, 'roster', sessionId] as const,
  students: (slug: string) => ['admin', slug, 'students'] as const,
  studentList: (slug: string, params: StudentQuery) => ['admin', slug, 'students', params] as const,
  staff: (slug: string) => ['admin', slug, 'staff'] as const,
  school: (slug: string) => ['admin', slug, 'school'] as const,
}

// ───────────── activities ─────────────

export function activitiesQuery(slug: string) {
  return queryOptions({
    queryKey: adminKeys.activities(slug),
    queryFn: async () => (await api.get<Schemas['ActivityList']>(`${base(slug)}/activities`)).activities,
  })
}

export function useActivities(slug: string): UseQueryResult<Activity[]> {
  return useQuery(activitiesQuery(slug))
}

function useInvalidate(): (...keys: ReadonlyArray<readonly unknown[]>) => Promise<void> {
  const qc = useQueryClient()
  return async (...keys) => {
    await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })))
  }
}

export function useSaveActivity(slug: string): UseMutationResult<Activity, Error, { id?: number; body: ActivityCreate | ActivityUpdate }> {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, body }) =>
      id === undefined
        ? api.post<Activity>(`${base(slug)}/activities`, body)
        : api.patch<Activity>(`${base(slug)}/activities/${id}`, body),
    onSuccess: () => invalidate(adminKeys.activities(slug), adminKeys.weeks(slug)),
  })
}

export function useDeleteActivity(slug: string): UseMutationResult<void, Error, { id: number; confirm: boolean }> {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, confirm }) => api.del<void>(`${base(slug)}/activities/${id}${confirmQ(confirm)}`),
    onSuccess: () => invalidate(adminKeys.activities(slug), adminKeys.weeks(slug), adminKeys.schedules(slug)),
  })
}

// ───────────── schedules ─────────────

export function schedulesQuery(slug: string) {
  return queryOptions({
    queryKey: adminKeys.schedules(slug),
    queryFn: async () => (await api.get<Schemas['ScheduleList']>(`${base(slug)}/schedules`)).schedules,
  })
}

export function useSchedules(slug: string): UseQueryResult<Schedule[]> {
  return useQuery(schedulesQuery(slug))
}

export function useSaveSchedule(
  slug: string,
): UseMutationResult<Schedule, Error, { id?: number; body: ScheduleCreate | ScheduleUpdate; confirm?: boolean }> {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, body, confirm = false }) =>
      id === undefined
        ? api.post<Schedule>(`${base(slug)}/schedules`, body)
        : api.patch<Schedule>(`${base(slug)}/schedules/${id}${confirmQ(confirm)}`, body),
    onSuccess: () => invalidate(adminKeys.schedules(slug), adminKeys.weeks(slug)),
  })
}

export function useDeleteSchedule(slug: string): UseMutationResult<void, Error, { id: number; confirm: boolean }> {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, confirm }) => api.del<void>(`${base(slug)}/schedules/${id}${confirmQ(confirm)}`),
    onSuccess: () => invalidate(adminKeys.schedules(slug), adminKeys.weeks(slug)),
  })
}

export function useScheduleWeek(slug: string, scheduleId: number | undefined, start: string): UseQueryResult<ScheduleWeek> {
  return useQuery({
    queryKey: adminKeys.week(slug, scheduleId ?? 0, start),
    queryFn: () => api.get<ScheduleWeek>(`${base(slug)}/schedules/${scheduleId}/week${q({ start })}`),
    enabled: scheduleId !== undefined,
    placeholderData: keepPreviousData,
  })
}

// ───────────── templates and sessions ─────────────

function useSessionInvalidate(slug: string): () => Promise<void> {
  const invalidate = useInvalidate()
  return () => invalidate(adminKeys.weeks(slug), adminKeys.schedules(slug), adminKeys.rosters(slug), adminKeys.activities(slug))
}

export function useCreateTemplate(slug: string): UseMutationResult<SessionTemplate, Error, TemplateCreate> {
  const done = useSessionInvalidate(slug)
  return useMutation({
    mutationFn: (body) => api.post<SessionTemplate>(`${base(slug)}/templates`, body),
    onSuccess: done,
  })
}

export function useUpdateTemplate(
  slug: string,
): UseMutationResult<SessionTemplate, Error, { id: number; body: TemplateUpdate; confirm?: boolean }> {
  const done = useSessionInvalidate(slug)
  return useMutation({
    mutationFn: ({ id, body, confirm = false }) => api.patch<SessionTemplate>(`${base(slug)}/templates/${id}${confirmQ(confirm)}`, body),
    onSuccess: done,
  })
}

export function useDeleteTemplate(slug: string): UseMutationResult<void, Error, { id: number; confirm: boolean }> {
  const done = useSessionInvalidate(slug)
  return useMutation({
    mutationFn: ({ id, confirm }) => api.del<void>(`${base(slug)}/templates/${id}${confirmQ(confirm)}`),
    onSuccess: done,
  })
}

export function useCreateSession(slug: string): UseMutationResult<AdminSession, Error, SessionCreate> {
  const done = useSessionInvalidate(slug)
  return useMutation({
    mutationFn: (body) => api.post<AdminSession>(`${base(slug)}/sessions`, body),
    onSuccess: done,
  })
}

export function useUpdateSession(slug: string): UseMutationResult<AdminSession, Error, { id: number; body: SessionUpdate }> {
  const done = useSessionInvalidate(slug)
  return useMutation({
    mutationFn: ({ id, body }) => api.patch<AdminSession>(`${base(slug)}/sessions/${id}`, body),
    onSuccess: done,
  })
}

export function useDeleteSession(slug: string): UseMutationResult<void, Error, { id: number; confirm: boolean }> {
  const done = useSessionInvalidate(slug)
  return useMutation({
    mutationFn: ({ id, confirm }) => api.del<void>(`${base(slug)}/sessions/${id}${confirmQ(confirm)}`),
    onSuccess: done,
  })
}

export function useCancelSession(slug: string): UseMutationResult<AdminSession, Error, { id: number; reason?: string }> {
  const done = useSessionInvalidate(slug)
  return useMutation({
    mutationFn: ({ id, reason }) =>
      api.post<AdminSession>(`${base(slug)}/sessions/${id}/cancel`, reason ? { reason } : undefined),
    onSuccess: done,
  })
}

export function useRoster(slug: string, sessionId: number | undefined): UseQueryResult<Roster> {
  return useQuery({
    queryKey: adminKeys.roster(slug, sessionId ?? 0),
    queryFn: () => api.get<Roster>(`${base(slug)}/sessions/${sessionId}/roster`),
    enabled: sessionId !== undefined,
  })
}

// ───────────── students ─────────────

export interface StudentQuery {
  q?: string
  status?: MembershipStatus
  limit?: number
  offset?: number
}

export function useStudents(slug: string, params: StudentQuery): UseQueryResult<StudentList> {
  return useQuery({
    queryKey: adminKeys.studentList(slug, params),
    queryFn: () => api.get<StudentList>(`${base(slug)}/students${q({ ...params })}`),
    placeholderData: keepPreviousData,
  })
}

function useStudentInvalidate(slug: string): () => Promise<void> {
  const invalidate = useInvalidate()
  return () => invalidate(adminKeys.students(slug), adminKeys.rosters(slug), adminKeys.weeks(slug))
}

export function useCreateStudent(slug: string): UseMutationResult<Student, Error, StudentCreate> {
  const done = useStudentInvalidate(slug)
  return useMutation({ mutationFn: (body) => api.post<Student>(`${base(slug)}/students`, body), onSuccess: done })
}

/** Edit: PATCH name and/or phone. */
export function useSaveStudent(slug: string): UseMutationResult<Student, Error, { id: number; body: StudentUpdate }> {
  const done = useStudentInvalidate(slug)
  return useMutation({
    mutationFn: ({ id, body }) => api.patch<Student>(`${base(slug)}/students/${id}`, body),
    onSuccess: done,
  })
}

export function useHoldStudent(slug: string): UseMutationResult<Student, Error, { id: number; cancelFutureBookings: boolean }> {
  const done = useStudentInvalidate(slug)
  return useMutation({
    mutationFn: ({ id, cancelFutureBookings }) =>
      api.post<Student>(`${base(slug)}/students/${id}/hold`, { cancel_future_bookings: cancelFutureBookings }),
    onSuccess: done,
  })
}

export function useUnholdStudent(slug: string): UseMutationResult<Student, Error, number> {
  const done = useStudentInvalidate(slug)
  return useMutation({ mutationFn: (id) => api.post<Student>(`${base(slug)}/students/${id}/unhold`), onSuccess: done })
}

export function useResendLink(slug: string): UseMutationResult<void, Error, number> {
  const done = useStudentInvalidate(slug)
  return useMutation({ mutationFn: (id) => api.post<void>(`${base(slug)}/students/${id}/resend-link`), onSuccess: done })
}

// ───────────── staff ─────────────

export function useStaff(slug: string, enabled = true): UseQueryResult<StaffMember[]> {
  return useQuery({
    queryKey: adminKeys.staff(slug),
    queryFn: async () => (await api.get<Schemas['StaffList']>(`${base(slug)}/staff`)).staff,
    enabled,
  })
}

export function useCreateStaff(slug: string): UseMutationResult<StaffMember, Error, StaffCreate> {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (body) => api.post<StaffMember>(`${base(slug)}/staff`, body),
    onSuccess: () => invalidate(adminKeys.staff(slug)),
  })
}

export function useUpdateStaff(slug: string): UseMutationResult<StaffMember, Error, { id: number; body: StaffUpdate }> {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, body }) => api.patch<StaffMember>(`${base(slug)}/staff/${id}`, body),
    // Changing my own name or role changes `/me` too.
    onSuccess: (m) => invalidate(adminKeys.staff(slug), ...(m.is_me ? [meKey] : [])),
  })
}

export function useDeleteStaff(slug: string): UseMutationResult<void, Error, number> {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (id) => api.del<void>(`${base(slug)}/staff/${id}`),
    onSuccess: () => invalidate(adminKeys.staff(slug)),
  })
}

// ───────── school and logo ─────────

/** `refetchInterval` polls while a payment waits for Paddle's webhook. */
export function useSchool(slug: string, refetchInterval: number | false = false): UseQueryResult<School> {
  return useQuery({
    queryKey: adminKeys.school(slug),
    queryFn: () => api.get<School>(`${base(slug)}/school`),
    refetchInterval,
  })
}

/** Stores the new school and refreshes `/me` (the layout shows the gym's name, color, slug and logo). */
function useSchoolDone(): (school: School) => Promise<void> {
  const qc = useQueryClient()
  return async (school) => {
    // A GET that started before the change must not write the older school back over this answer.
    await qc.cancelQueries({ queryKey: adminKeys.school(school.gym.slug) })
    qc.setQueryData(adminKeys.school(school.gym.slug), school)
    await qc.invalidateQueries({ queryKey: meKey })
  }
}

/** sessionStorage flag set before the reload that follows a link (slug) change. */
export const SCHOOL_SAVED_KEY = 'dt.school.saved'

export function useUpdateSchool(slug: string): UseMutationResult<School, Error, SchoolUpdate> {
  const done = useSchoolDone()
  return useMutation({
    mutationFn: (body) => api.patch<School>(`${base(slug)}/school`, body),
    onSuccess: async (school) => {
      if (school.gym.slug !== slug) {
        // The URL, the route guard and the cached `/me` all carry the old slug: load the new address fresh.
        // The page there shows the "saved" confirmation once (SCHOOL_SAVED_KEY).
        try {
          sessionStorage.setItem(SCHOOL_SAVED_KEY, '1')
        } catch {
          // storage off: the reload alone shows the new address
        }
        window.location.assign(`/admin/${encodeURIComponent(school.gym.slug)}/escuela`)
        return
      }
      await done(school)
    },
  })
}

/** `PUT /admin/{slug}/logo`: square JPEG made in the browser first, like the profile photo. */
export function useUploadLogo(slug: string): UseMutationResult<School, Error, Blob> {
  const done = useSchoolDone()
  return useMutation({
    mutationFn: async (file) => {
      const jpeg = await resizePhoto(file)
      const form = new FormData()
      form.append('logo', jpeg, 'logo.jpg')
      return api.put<School>(`${base(slug)}/logo`, form)
    },
    onSuccess: done,
  })
}

export function useDeleteLogo(slug: string): UseMutationResult<School, Error, void> {
  const done = useSchoolDone()
  return useMutation({ mutationFn: () => api.del<School>(`${base(slug)}/logo`), onSuccess: done })
}

export function useCancelLogo(slug: string): UseMutationResult<School, Error, void> {
  const done = useSchoolDone()
  return useMutation({ mutationFn: () => api.post<School>(`${base(slug)}/logo/cancel`), onSuccess: done })
}

/** Paddle customer portal (payment method, invoices); the link works for a short time only. */
export function useLogoPortal(slug: string): UseMutationResult<string, Error, void> {
  return useMutation({
    mutationFn: async () => (await api.post<Schemas['LogoPortal']>(`${base(slug)}/logo/portal`)).url,
  })
}
