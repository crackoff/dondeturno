import { describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch } from './client'
import { apiErrorText } from './errors'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('apiFetch', () => {
  it('sends JSON with the content type on mutations and same-origin cookies', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(apiFetch('POST', '/auth/request-link', { country: 'UY', phone: '099 123 456' })).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/request-link',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({ country: 'UY', phone: '099 123 456' }),
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      }),
    )
  })

  it('sets the JSON content type on mutations without a body', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await apiFetch('POST', '/auth/logout')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/logout',
      expect.objectContaining({ headers: expect.objectContaining({ 'Content-Type': 'application/json' }) }),
    )
  })

  it('returns parsed JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { user: { id: 1 } })))
    await expect(apiFetch('GET', '/me')).resolves.toEqual({ user: { id: 1 } })
  })

  it('turns {error:{code}} into ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(404, { error: { code: 'phone_not_found', message: 'x' } })))
    const err = await apiFetch('POST', '/auth/request-link', {}).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 404, code: 'phone_not_found' })
  })

  it('falls back to a code from the status when the body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Bad Gateway', { status: 502 })))
    await expect(apiFetch('GET', '/me')).rejects.toMatchObject({ status: 502, code: 'server_error' })
  })

  it('reports network failures as code "network"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(apiFetch('GET', '/me')).rejects.toMatchObject({ status: 0, code: 'network' })
  })
})

describe('apiErrorText', () => {
  it('translates known codes', () => {
    expect(apiErrorText(new ApiError(429, 'rate_limited'), 'es')).toBe('Demasiados intentos. Esperá unos minutos.')
    expect(apiErrorText(new ApiError(429, 'rate_limited'), 'en')).toBe('Too many attempts. Wait a few minutes.')
  })

  it('prefers the area catalog', () => {
    const area = { 'error.capacity_below_bookings': 'El cupo es menor que los anotados.' }
    expect(apiErrorText(new ApiError(409, 'capacity_below_bookings'), 'es', area)).toBe('El cupo es menor que los anotados.')
  })

  it('falls back to a generic text', () => {
    expect(apiErrorText(new ApiError(400, 'something_new'), 'es')).toBe('Algo salió mal. Probá de nuevo.')
    expect(apiErrorText(new Error('boom'), 'en')).toBe('Something went wrong. Try again.')
  })
})
