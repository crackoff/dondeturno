// School registration API (`/signup/*`).
import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { api } from '@/api/client'
import { meKey } from '@/api/me'
import type { Me, SchoolSignup, SignupCountry, SlugCheck } from '@/api/types'

/** `GET /signup/slug`: available, invalid or taken (with free suggestions). Runs only for a non-empty slug. */
export function useSlugCheck(slug: string, name: string, country: SignupCountry): UseQueryResult<SlugCheck> {
  return useQuery({
    queryKey: ['signup', 'slug', slug, name, country] as const,
    queryFn: ({ signal }) => {
      const q = new URLSearchParams({ slug, country })
      if (name.trim()) q.set('name', name.trim().slice(0, 120))
      return api.get<SlugCheck>(`/signup/slug?${q.toString()}`, { signal })
    },
    enabled: slug !== '',
    staleTime: 30_000,
    retry: false,
  })
}

/** `POST /signup/schools` → Me with the new admin membership. */
export function useCreateSchool(): UseMutationResult<Me, Error, SchoolSignup> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: SchoolSignup) => api.post<Me>('/signup/schools', body),
    onSuccess: (me) => {
      qc.setQueryData(meKey, me)
    },
  })
}
