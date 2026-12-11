// School sign-in routes through the real route tree: expired email links, remembered pages, the options check.
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { rememberAfterLogin } from '@/lib/session'
import { json, meOf, member, renderApp, stubApi } from '@/test/app'

const STAFF_EMAIL = 'valentina@yogamalvin.uy'

describe('email links', () => {
  it('sends an email link the cleanup already deleted to "Este link ya no sirve"', async () => {
    stubApi(null, (path) => (path === '/auth/redeem' ? json(400, { error: { code: 'code_invalid', message: 'x' } }) : undefined))
    const router = await renderApp('/l/K7Q2X9PM?via=email')
    await userEvent.click(await screen.findByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('heading', { name: 'Este link ya no sirve' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/escuela')
  })

  it('keeps "Este link ya no sirve" for someone already signed in', async () => {
    stubApi(meOf([member(11, 'admin', 'yoga-malvin')], false, STAFF_EMAIL))
    const router = await renderApp('/escuela?link=expired')
    expect(await screen.findByRole('heading', { name: 'Este link ya no sirve' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/escuela')
  })

  it('keeps the SMS error screen for SMS links', async () => {
    stubApi(null, (path) => (path === '/auth/redeem' ? json(400, { error: { code: 'code_invalid', message: 'x' } }) : undefined))
    const router = await renderApp('/l/K7Q2X9PM')
    await userEvent.click(await screen.findByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('heading', { name: 'Este link no es válido' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/l/K7Q2X9PM')
  })
})

describe('/escuela after Google', () => {
  it('opens the page remembered before signing in, once', async () => {
    stubApi(meOf([member(11, 'admin', 'yoga-malvin')], false, STAFF_EMAIL))
    rememberAfterLogin('/admin/yoga-malvin/estudiantes')
    const router = await renderApp('/escuela')
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/yoga-malvin/estudiantes'))
  })

  it('otherwise opens the start page', async () => {
    stubApi(meOf([], false, STAFF_EMAIL))
    const router = await renderApp('/escuela')
    await waitFor(() => expect(router.state.location.pathname).toBe('/escuela/nueva'))
  })
})

describe('sign-in form', () => {
  it('does not send the link while the sign-in options are unavailable', async () => {
    const fetchMock = stubApi(null)
    await renderApp('/escuela')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Correo electrónico' }), STAFF_EMAIL)
    await userEvent.click(screen.getByRole('button', { name: 'Enviarme el link' }))
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([path]) => String(path).endsWith('/auth/email-link'))).toBe(false)
  })
})
