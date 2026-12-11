import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { json, meOf, member, stubApi } from '@/test/app'
import { redirectHomeToPanel } from './guards'

const client = (): QueryClient => new QueryClient({ defaultOptions: { queries: { retry: false } } })

describe('redirectHomeToPanel (`/`)', () => {
  it('lets a signed-out visitor see the public page', async () => {
    stubApi(null)
    await expect(redirectHomeToPanel(client())).resolves.toBeUndefined()
  })

  it('lets a student see the calendar', async () => {
    stubApi(meOf([member(10, 'student', 'nautico-ribera')]))
    await expect(redirectHomeToPanel(client())).resolves.toBeUndefined()
  })

  it('sends a school admin to the admin panel', async () => {
    stubApi(meOf([member(11, 'admin', 'nautico-ribera')]))
    await expect(redirectHomeToPanel(client())).rejects.toMatchObject({ options: { href: '/admin/nautico-ribera/horarios' } })
  })

  it('sends the platform owner to the platform', async () => {
    stubApi(meOf([], true))
    await expect(redirectHomeToPanel(client())).rejects.toMatchObject({ options: { href: '/platform' } })
  })

  it('shows the public page when /me answers with a server error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(500, { error: { code: 'server_error', message: 'boom' } })),
    )
    await expect(redirectHomeToPanel(client())).resolves.toBeUndefined()
  })

  it('stops on a network error so the retry screen can show', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await expect(redirectHomeToPanel(client())).rejects.toMatchObject({ code: 'network' })
  })
})
