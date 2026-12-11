import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { setLocalLocale } from '@/i18n/locale'
import { LoginPage } from './LoginPage'

function renderLogin() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LoginPage />
    </QueryClientProvider>,
  )
}

describe('LoginPage', () => {
  it('asks for the number when it is empty', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderLogin()
    await userEvent.click(screen.getByRole('button', { name: 'Enviarme el link' }))
    expect(await screen.findByText('Falta el número')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows "phone not found" from the API', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 'phone_not_found', message: 'not found' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderLogin()
    await userEvent.type(screen.getByLabelText('Número de celular'), '99 123 499')
    await userEvent.click(screen.getByRole('button', { name: 'Enviarme el link' }))
    expect(await screen.findByText('No encontramos este teléfono')).toBeInTheDocument()
    expect(screen.getByLabelText('Número de celular')).toHaveAttribute('aria-invalid', 'true')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/request-link',
      expect.objectContaining({ body: JSON.stringify({ country: 'UY', phone: '99 123 499', locale: 'es' }) }),
    )
  })

  it('shows "Revisá tus SMS" after the link is sent', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Número de celular'), '99 123 456')
    await userEvent.click(screen.getByRole('button', { name: 'Enviarme el link' }))
    expect(await screen.findByRole('heading', { name: 'Revisá tus SMS' })).toBeInTheDocument()
    expect(screen.getByText('+598 99 123 456')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reenviar en 1:00|Reenviar en 0:5\d/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar número' }))
    expect(screen.getByRole('heading', { name: 'Ingresá con tu teléfono' })).toBeInTheDocument()
  })

  it('links school staff to the school sign-in', () => {
    renderLogin()
    expect(screen.getByRole('link', { name: /¿Tenés una escuela o gimnasio\?\s*Entrá o registrala gratis/ })).toHaveAttribute('href', '/escuela')
  })

  it('uses the saved language', () => {
    setLocalLocale('en')
    renderLogin()
    expect(screen.getByRole('heading', { name: 'Sign in with your phone' })).toBeInTheDocument()
    setLocalLocale('es')
  })
})
