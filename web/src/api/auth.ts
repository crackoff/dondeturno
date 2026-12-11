import { queryOptions, useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { setLocalLocale } from '@/i18n/locale'
import { API_BASE, api } from './client'
import { meKey } from './me'
import type { AuthOptions, EmailLinkRequest, Me, RedeemRequest, RequestLinkRequest } from './types'

/** `POST /auth/request-link` → 204. Errors: phone_invalid, phone_country_not_supported, phone_not_found, rate_limited. */
export function requestLink(body: RequestLinkRequest): Promise<void> {
  return api.post<void>('/auth/request-link', body)
}

/** `POST /auth/redeem` → Me and the session cookie. Errors: code_invalid, link_expired, link_used, rate_limited. */
export function redeem(code: string): Promise<Me> {
  const body: RedeemRequest = { code: code.trim().toUpperCase() }
  return api.post<Me>('/auth/redeem', body)
}

/** `POST /auth/email-link` → 204 (school staff). Errors: email_invalid, captcha_failed, rate_limited. */
export function requestEmailLink(body: EmailLinkRequest): Promise<void> {
  return api.post<void>('/auth/email-link', body)
}

/** Where the browser goes to sign in with a provider (a redirect flow, not a fetch). */
export function oauthStartUrl(provider: 'google'): string {
  return `${API_BASE}/auth/oauth/${provider}/start`
}

/** `GET /auth/options`: which sign-in providers are on, and the Turnstile site key (null = no captcha). */
export const authOptionsQuery = queryOptions({
  queryKey: ['auth', 'options'] as const,
  queryFn: () => api.get<AuthOptions>('/auth/options'),
  staleTime: 60 * 60_000,
})

/** The options query itself: callers wait for success before sending a form (a null site key only counts then). */
export function useAuthOptions(): UseQueryResult<AuthOptions> {
  return useQuery(authOptionsQuery)
}

export function useRequestEmailLink(): UseMutationResult<void, Error, EmailLinkRequest> {
  return useMutation({ mutationFn: requestEmailLink })
}

export function logout(): Promise<void> {
  return api.post<void>('/auth/logout')
}

export function useRequestLink(): UseMutationResult<void, Error, RequestLinkRequest> {
  return useMutation({ mutationFn: requestLink })
}

export function useRedeem(): UseMutationResult<Me, Error, string> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: redeem,
    onSuccess: (me) => {
      setLocalLocale(me.user.locale)
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] })
      qc.setQueryData(meKey, me)
    },
  })
}

/** Logs out (server session and cookie), forgets cached data, goes to /login. The language stays. */
export function useLogout(): UseMutationResult<void, Error, void> {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () => logout(),
    onSettled: async () => {
      qc.setQueryData(meKey, null)
      await navigate({ to: '/login', replace: true })
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] })
    },
  })
}
