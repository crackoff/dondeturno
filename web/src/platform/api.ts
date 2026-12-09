// Platform owner queries and mutations (`/platform/gyms`).
import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { Schemas } from '@/api/types'

export type PlatformGym = Schemas['PlatformGym']
export type PlatformGymCreate = Schemas['PlatformGymCreate']
export type PlatformGymUpdate = Schemas['PlatformGymUpdate']

export const gymsKey = ['platform', 'gyms'] as const

export function usePlatformGyms(): UseQueryResult<PlatformGym[]> {
  return useQuery({
    queryKey: gymsKey,
    queryFn: async () => (await api.get<Schemas['PlatformGymList']>('/platform/gyms')).gyms,
  })
}

/** Puts the returned gym into the cached list (and refetches in the background). */
function useGymMutation<V>(fn: (v: V) => Promise<PlatformGym>): UseMutationResult<PlatformGym, Error, V> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (gym) => {
      qc.setQueryData<PlatformGym[]>(gymsKey, (list) => {
        if (!list) return list
        const i = list.findIndex((g) => g.id === gym.id)
        return i === -1 ? [...list, gym] : list.map((g) => (g.id === gym.id ? gym : g))
      })
      void qc.invalidateQueries({ queryKey: gymsKey })
    },
  })
}

export function useCreateGym(): UseMutationResult<PlatformGym, Error, PlatformGymCreate> {
  return useGymMutation((body: PlatformGymCreate) => api.post<PlatformGym>('/platform/gyms', body))
}

export function useUpdateGym(): UseMutationResult<PlatformGym, Error, { id: number; body: PlatformGymUpdate }> {
  return useGymMutation(({ id, body }: { id: number; body: PlatformGymUpdate }) => api.patch<PlatformGym>(`/platform/gyms/${id}`, body))
}

export function useSetGymSuspended(): UseMutationResult<PlatformGym, Error, { id: number; suspended: boolean }> {
  return useGymMutation(({ id, suspended }: { id: number; suspended: boolean }) =>
    api.post<PlatformGym>(`/platform/gyms/${id}/${suspended ? 'suspend' : 'resume'}`),
  )
}
