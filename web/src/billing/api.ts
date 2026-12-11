// Public Paddle settings (`GET /billing/config`): whether checkout is on, sandbox or production, the
// client-side token and the logo price. They only change with a deploy.
import { queryOptions, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { BillingConfig } from './paddle'

export const billingConfigQuery = queryOptions({
  queryKey: ['billing', 'config'] as const,
  queryFn: () => api.get<BillingConfig>('/billing/config'),
  staleTime: Infinity,
})

export function useBillingConfig(): UseQueryResult<BillingConfig> {
  return useQuery(billingConfigQuery)
}
