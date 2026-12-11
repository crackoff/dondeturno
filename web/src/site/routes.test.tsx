// The public routes, rendered through the real route tree: `/`, `/precios`, `/escuela` and the six legal pages.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { calendar, session } from '@/student/fixtures'
import { json, meOf, member, renderApp, stubApi } from '@/test/app'
import { CONTACT_EMAIL, LOGO_PRICE_USD, REFUND_DAYS } from './config'
import { LEGAL_CONTENT } from './legal'

const HERO = 'Tus estudiantes reservan su clase desde el celular.'

/** `href` of every link on the page. */
function hrefs(): string[] {
  return screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '')
}

describe('/ (signed out)', () => {
  it('shows the public page', async () => {
    stubApi(null)
    await renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: HERO })).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('DondeTurno · Agenda de clases para gimnasios y escuelas'))
  })

  it('says what the product is, that it is free, and what the logo costs', async () => {
    stubApi(null)
    await renderApp('/')
    await screen.findByRole('heading', { level: 1, name: HERO })
    expect(screen.getByRole('heading', { name: 'Gratis para siempre. Sin letra chica.' })).toBeInTheDocument()
    expect(screen.getByText('USD 0')).toBeInTheDocument()
    expect(screen.getByText(`USD ${LOGO_PRICE_USD}`)).toBeInTheDocument()
    expect(screen.getByText('/ año + IVA')).toBeInTheDocument()
    expect(screen.getByText('El logo de tu escuela')).toBeInTheDocument()
    expect(screen.getByText(/El precio no incluye impuestos: Paddle suma el que corresponda en tu país al pagar/)).toBeInTheDocument()
    expect(screen.getByText('Estudiantes ilimitados.', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(`Podés pedir el reembolso completo dentro de los ${REFUND_DAYS} días de cada pago.`)).toBeInTheDocument()
    expect(screen.queryByText(/no tiene reembolso/i)).not.toBeInTheDocument()
  })

  it('keeps the student sign-in one tap away', async () => {
    stubApi(null)
    await renderApp('/')
    const link = await screen.findByRole('link', { name: 'Soy estudiante: ingresar' })
    expect(link).toHaveAttribute('href', '/login')
  })

  it('sends "register my school" to the school page, not to a dead link', async () => {
    stubApi(null)
    await renderApp('/')
    await screen.findByRole('heading', { level: 1, name: HERO })
    for (const link of screen.getAllByRole('link', { name: 'Registrar mi escuela gratis' })) expect(link).toHaveAttribute('href', '/escuela')
    expect(screen.getByRole('link', { name: 'Entrar a mi escuela' })).toHaveAttribute('href', '/escuela')
    for (const href of hrefs()) expect(href === '' || href === '#', `dead link: "${href}"`).toBe(false)
  })

  it('links pricing, the three legal texts and the contact email from the footer', async () => {
    stubApi(null)
    await renderApp('/')
    await screen.findByRole('heading', { level: 1, name: HERO })
    const footer = screen.getByRole('navigation', { name: 'Información legal y contacto' })
    expect(within(footer).getByRole('link', { name: 'Precios' })).toHaveAttribute('href', '/precios')
    expect(within(footer).getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terminos')
    expect(within(footer).getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacidad')
    expect(within(footer).getByRole('link', { name: 'Reembolsos' })).toHaveAttribute('href', '/reembolsos')
    expect(within(footer).getByRole('link', { name: CONTACT_EMAIL })).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`)
  })

  it('still shows the public page when /me fails with a server error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(500, { error: { code: 'server_error', message: 'boom' } })),
    )
    await renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: HERO })).toBeInTheDocument()
  })

  it('sends an admin to the panel when /me recovers after a server error', async () => {
    let calls = 0
    const admin = meOf([member(11, 'admin', 'nautico-ribera', 'Náutico Ribera')])
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input !== '/api/v1/me') return json(404, { error: { code: 'not_found', message: 'not found' } })
        calls += 1
        return calls === 1 ? json(500, { error: { code: 'server_error', message: 'boom' } }) : json(200, admin)
      }),
    )
    const router = await renderApp('/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/nautico-ribera/horarios'))
  })
})

describe('/ (signed in)', () => {
  it('shows the student calendar, not the public page', async () => {
    stubApi(meOf([member(10, 'student', 'nautico-ribera', 'Náutico Ribera')]), (path) => {
      if (path.startsWith('/gyms/nautico-ribera/calendar')) return json(200, calendar([session(1)]))
      if (path.startsWith('/gyms/nautico-ribera/my-bookings')) return json(200, { bookings: [] })
      return undefined
    })
    await renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Náutico Ribera' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: HERO })).not.toBeInTheDocument()
  })

  it('does not hide the legal pages from a signed-in person', async () => {
    stubApi(meOf([member(10, 'student', 'nautico-ribera', 'Náutico Ribera')]))
    await renderApp('/terminos')
    expect(await screen.findByRole('heading', { level: 1, name: 'Términos y condiciones' })).toBeInTheDocument()
  })
})

describe('/precios', () => {
  it('is the pricing on its own page', async () => {
    stubApi(null)
    await renderApp('/precios')
    expect(await screen.findByRole('heading', { level: 1, name: 'Gratis para siempre. Sin letra chica.' })).toBeInTheDocument()
    expect(screen.getByText(`USD ${LOGO_PRICE_USD}`)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: HERO })).not.toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('Precios · DondeTurno'))
  })
})

describe('/escuela', () => {
  it('shows the school sign-in: Google, email link, the student way and the legal texts', async () => {
    stubApi(null)
    await renderApp('/escuela')
    expect(await screen.findByRole('heading', { name: 'Ingresá a tu escuela' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continuar con Google' })).toHaveAttribute('href', '/api/v1/auth/oauth/google/start')
    expect(screen.getByRole('textbox', { name: 'Correo electrónico' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviarme el link' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /¿Sos estudiante\?/ })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terminos')
  })

  it('sends school staff without a school from / to the registration form', async () => {
    stubApi(meOf([], false, 'valentina@yogamalvin.uy'))
    const router = await renderApp('/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/escuela/nueva'))
  })
})

describe('/login keeps working', () => {
  it('shows the phone sign-in with a way to the school page and the legal texts', async () => {
    stubApi(null)
    await renderApp('/login')
    expect(await screen.findByRole('heading', { name: 'Ingresá con tu teléfono' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /¿Tenés una escuela o gimnasio\?/ })).toHaveAttribute('href', '/escuela')
    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacidad')
  })
})

const LEGAL_ROUTES = [
  ['/terminos', 'Términos y condiciones', 'es'],
  ['/privacidad', 'Política de privacidad', 'es'],
  ['/reembolsos', 'Política de reembolsos', 'es'],
  ['/en/terms', 'Terms of Service', 'en'],
  ['/en/privacy', 'Privacy Policy', 'en'],
  ['/en/refunds', 'Refund Policy', 'en'],
] as const

describe('legal pages', () => {
  it.each(LEGAL_ROUTES)('%s opens without signing in', async (path, title, lang) => {
    stubApi(null)
    await renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    await waitFor(() => expect(document.documentElement.lang).toBe(lang))
    expect(document.title).toBe(`${title} · DondeTurno`)
  })

  it('numbers every section and links it from the table of contents', async () => {
    stubApi(null)
    await renderApp('/terminos')
    await screen.findByRole('heading', { level: 1, name: 'Términos y condiciones' })
    const toc = screen.getByRole('complementary', { name: 'En esta página' })
    const sections = LEGAL_CONTENT.es.terms.sections
    const links = within(toc).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(sections.map((s) => `#${s.id}`))
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(sections.length)
  })

  it('links the three documents, the contact email and the way back home', async () => {
    stubApi(null)
    await renderApp('/privacidad')
    await screen.findByRole('heading', { level: 1, name: 'Política de privacidad' })
    const tabs = screen.getByRole('navigation', { name: 'Documentos legales' })
    expect(within(tabs).getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terminos')
    expect(within(tabs).getByRole('link', { name: 'Privacidad' })).toHaveAttribute('aria-current', 'page')
    expect(within(tabs).getByRole('link', { name: 'Reembolsos' })).toHaveAttribute('href', '/reembolsos')
    expect(screen.getAllByRole('link', { name: CONTACT_EMAIL })[0]).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`)
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/')
  })

  it('the Spanish text has no translation banner; the English one says Spanish governs', async () => {
    stubApi(null)
    await renderApp('/terminos')
    await screen.findByRole('heading', { level: 1, name: 'Términos y condiciones' })
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('the English text points to the Spanish one', async () => {
    stubApi(null)
    await renderApp('/en/terms')
    await screen.findByRole('heading', { level: 1, name: 'Terms of Service' })
    const note = screen.getByRole('note')
    expect(within(note).getByText(/Spanish text is the one that governs/)).toBeInTheDocument()
    expect(within(note).getByRole('link', { name: 'Read the Spanish text' })).toHaveAttribute('href', '/terminos')
  })

  it('switches between Spanish and English on the same document', async () => {
    stubApi(null)
    await renderApp('/reembolsos')
    await screen.findByRole('heading', { level: 1, name: 'Política de reembolsos' })
    const group = screen.getByRole('group', { name: 'Idioma' })
    expect(within(group).getByRole('link', { name: 'ES' })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(within(group).getByRole('link', { name: 'EN' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Refund Policy' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Language' })).getByRole('link', { name: 'ES' })).toHaveAttribute('href', '/reembolsos')
  })

  it('shows the price from the same constant as the public page', async () => {
    stubApi(null)
    await renderApp('/en/terms')
    await screen.findByRole('heading', { level: 1, name: 'Terms of Service' })
    expect(screen.getAllByText(new RegExp(`USD ${LOGO_PRICE_USD}`)).length).toBeGreaterThan(0)
  })
})
