// Fetch wrapper for /api/v1: same-origin cookies, JSON in and out,
// `Content-Type: application/json` on every mutation (the server's CSRF rule),
// and errors `{error:{code}}` turned into `ApiError` (show them with `apiErrorText`).

export const API_BASE = '/api/v1'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: Record<string, unknown> | undefined

  constructor(status: number, code: string, message?: string, details?: Record<string, unknown>) {
    super(message ?? code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function isApiError(err: unknown, code?: string): err is ApiError {
  return err instanceof ApiError && (code === undefined || err.code === code)
}

export interface RequestOptions {
  signal?: AbortSignal
}

function codeForStatus(status: number): string {
  if (status === 401) return 'unauthenticated'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 429) return 'rate_limited'
  if (status >= 500) return 'server_error'
  return 'unknown'
}

export async function apiFetch<T>(method: HttpMethod, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let payload: BodyInit | undefined
  if (body instanceof FormData) {
    payload = body // multipart (PUT /me/photo): the browser sets the boundary header
  } else if (method !== 'GET') {
    headers['Content-Type'] = 'application/json'
    if (body !== undefined) payload = JSON.stringify(body)
  }

  let res: Response
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      body: payload,
      credentials: 'same-origin',
      signal: opts.signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'network')
  }

  if (res.status === 204) return undefined as T

  const text = await res.text()
  let data: unknown
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = undefined
    }
  }

  if (!res.ok) {
    const e = (data as { error?: { code?: unknown; message?: unknown; details?: unknown } } | undefined)?.error
    const code = typeof e?.code === 'string' && e.code ? e.code : codeForStatus(res.status)
    const message = typeof e?.message === 'string' ? e.message : undefined
    const details = e?.details && typeof e.details === 'object' ? (e.details as Record<string, unknown>) : undefined
    throw new ApiError(res.status, code, message, details)
  }

  return data as T
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => apiFetch<T>('GET', path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => apiFetch<T>('POST', path, body, opts),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => apiFetch<T>('PUT', path, body, opts),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => apiFetch<T>('PATCH', path, body, opts),
  del: <T>(path: string, body?: unknown, opts?: RequestOptions) => apiFetch<T>('DELETE', path, body, opts),
}
