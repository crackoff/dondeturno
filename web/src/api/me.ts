import { queryOptions, useMutation, useQuery, useQueryClient, type UseMutationResult } from '@tanstack/react-query'
import { useRef } from 'react'
import type { Locale } from '@/i18n/core'
import { setLocalLocale } from '@/i18n/locale'
import { api, isApiError } from './client'
import type { Me, UpdateMeRequest } from './types'

export const meKey = ['me'] as const

/** `GET /me`; a 401 is not an error here: it means "signed out" (null). */
export async function fetchMe(): Promise<Me | null> {
  try {
    const me = await api.get<Me>('/me')
    setLocalLocale(me.user.locale)
    return me
  } catch (err) {
    if (isApiError(err) && err.status === 401) return null
    throw err
  }
}

export const meQueryOptions = queryOptions({
  queryKey: meKey,
  queryFn: fetchMe,
  staleTime: 5 * 60_000,
})

/** Current user or null when signed out (undefined while the first load runs). */
export function useMe(): Me | null | undefined {
  return useQuery(meQueryOptions).data
}

/**
 * Current user inside signed-in routes (the `authed` route guard loaded it before render).
 * Keeps the last value while logging out, so screens do not flash before the redirect.
 */
export function useAuthedMe(): Me {
  const data = useQuery(meQueryOptions).data
  const last = useRef<Me | null>(null)
  if (data) last.current = data
  if (!last.current) throw new Error('useAuthedMe() used outside a signed-in route')
  return last.current
}

/**
 * Changes the UI language: at once locally (localStorage), and with `PATCH /me` when signed in.
 * If the server call fails the local choice stays; the next `GET /me` brings the saved one back.
 */
export function useChangeLocale(): UseMutationResult<Me | null, Error, Locale> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (locale: Locale) => {
      setLocalLocale(locale)
      const me = qc.getQueryData<Me | null>(meKey)
      if (!me) return null
      const body: UpdateMeRequest = { locale }
      return api.patch<Me>('/me', body)
    },
    onSuccess: (me) => {
      if (me) qc.setQueryData(meKey, me)
    },
  })
}
