import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './client'
import { meKey } from './me'

export interface QueryClientHooks {
  /** Called when any request answers 401 (session expired or revoked). */
  onUnauthenticated?: () => void
}

export function createQueryClient(hooks: QueryClientHooks = {}): QueryClient {
  const handle = (err: unknown): void => {
    if (err instanceof ApiError && err.status === 401) {
      client.setQueryData(meKey, null)
      hooks.onUnauthenticated?.()
    }
  }
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, err) => {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) return false
          return failureCount < 2
        },
      },
      mutations: { retry: false },
    },
  })
  return client
}
