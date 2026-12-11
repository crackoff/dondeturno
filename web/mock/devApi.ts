// Dev-only in-memory mock of the auth part of /api/v1, used by `npm run dev:mock`.
// It is a Vite dev-server middleware: it never ships in the build.
//
// Phones that work (any country, spaces ignored):
//   …123456  → Laura Martín: student in 2 gyms + admin of nautico-ribera   (SMS code K7Q2X9PM)
//   …000001  → platform owner + teacher of a suspended gym                  (SMS code PLAT0001)
//   …55550142 / …912345678 → student only                                    (SMS code STUD0001)
// Anything else → 404 phone_not_found; fewer than 6 digits → 400 phone_invalid; …429429 → 429.
// Extra codes for /l/{code}: EXPIRED1 → 410 link_expired, USED0001 → 410 link_used, others → 400 code_invalid.
// School staff: POST /auth/email-link with any address logs the link (code EMAIL001: a new school owner who
// registers at /escuela/nueva; slugs "ribera" and "fuerzabox" are taken); MAILGONE → 410 link_used (email).
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

type Locale = 'es' | 'en'
type Role = 'student' | 'teacher' | 'admin'

interface MockGym {
  id: number
  slug: string
  name: string
  color: string
  country: 'UY' | 'AR' | 'BR'
  timezone: string
  status: 'active' | 'suspended'
  logo_url: string | null
}

interface MockUser {
  id: number
  phone: string | null
  email: string | null
  locale: Locale
  is_platform_owner: boolean
  code: string
  memberships: { id: number; role: Role; status: 'active' | 'hold'; full_name: string; gym: MockGym }[]
}

const gyms: Record<string, MockGym> = {
  nr: { id: 3, slug: 'nautico-ribera', name: 'Náutico Ribera', color: '#0A6E69', country: 'UY', timezone: 'America/Montevideo', status: 'active', logo_url: null },
  rd: { id: 4, slug: 'remo-delta', name: 'Club de Remo Delta', color: '#3E63DD', country: 'AR', timezone: 'America/Argentina/Buenos_Aires', status: 'active', logo_url: null },
  pb: { id: 5, slug: 'punta-brava', name: 'Escuela de Surf Punta Brava', color: '#C2410C', country: 'UY', timezone: 'America/Montevideo', status: 'suspended', logo_url: null },
}

const users: MockUser[] = [
  {
    id: 1, phone: '+59899123456', email: null, locale: 'es', is_platform_owner: false, code: 'K7Q2X9PM',
    memberships: [
      { id: 10, role: 'student', status: 'active', full_name: 'Laura Martín', gym: gyms.nr },
      { id: 11, role: 'admin', status: 'active', full_name: 'Laura Martín', gym: gyms.nr },
      { id: 12, role: 'student', status: 'hold', full_name: 'Laura Martín', gym: gyms.rd },
    ],
  },
  {
    id: 2, phone: '+59899000001', email: null, locale: 'en', is_platform_owner: true, code: 'PLAT0001',
    memberships: [{ id: 20, role: 'teacher', status: 'active', full_name: 'Diego Torres', gym: gyms.pb }],
  },
  {
    id: 3, phone: '+5491155550142', email: null, locale: 'es', is_platform_owner: false, code: 'STUD0001',
    memberships: [{ id: 30, role: 'student', status: 'active', full_name: 'Ana Pérez', gym: gyms.rd }],
  },
  { id: 4, phone: null, email: 'valentina@yogamalvin.uy', locale: 'es', is_platform_owner: false, code: 'EMAIL001', memberships: [] },
]

const takenSlugs = new Set(['ribera', 'fuerzabox', 'nautico-ribera', 'remo-delta', 'punta-brava', 'admin', 'api', 'login'])

function findUserByTyped(digits: string): MockUser | undefined {
  if (digits.endsWith('123456')) return users[0]
  if (digits.endsWith('000001')) return users[1]
  if (digits.endsWith('55550142') || digits.endsWith('912345678')) return users[2]
  return undefined
}

function toMe(u: MockUser) {
  return {
    user: {
      id: u.id,
      phone: u.phone,
      email: u.email,
      email_verified: u.email !== null,
      photo_url: null,
      locale: u.locale,
      is_platform_owner: u.is_platform_owner,
    },
    memberships: u.memberships,
  }
}

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}): void {
  res.statusCode = status
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  if (body === undefined) {
    res.end()
    return
  }
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function fail(res: ServerResponse, status: number, code: string): void {
  send(res, status, { error: { code, message: code } })
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8')
    })
    req.on('end', () => {
      try {
        const v: unknown = raw ? JSON.parse(raw) : {}
        resolve(v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
      } catch {
        resolve({})
      }
    })
  })
}

function sessionUser(req: IncomingMessage): MockUser | undefined {
  const m = /(?:^|;\s*)dt_session=mock-(\d+)/.exec(req.headers.cookie ?? '')
  return m ? users.find((u) => u.id === Number(m[1])) : undefined
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://mock')
  const route = `${req.method ?? 'GET'} ${url.pathname}`
  await delay(350)

  if (req.method !== 'GET' && !String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    return fail(res, 415, 'unsupported_media_type')
  }

  switch (route) {
    case 'POST /auth/request-link': {
      const body = await readBody(req)
      const digits = String(body.phone ?? '').replace(/\D/g, '')
      if (!['UY', 'AR', 'BR'].includes(String(body.country))) return fail(res, 400, 'phone_country_not_supported')
      if (digits.length < 6) return fail(res, 400, 'phone_invalid')
      if (digits.endsWith('429429')) return fail(res, 429, 'rate_limited')
      const user = findUserByTyped(digits)
      if (!user) return fail(res, 404, 'phone_not_found')
      if (body.locale === 'es' || body.locale === 'en') user.locale = body.locale
      console.log(`\n[mock sms] to ${user.phone}: http://localhost:5173/l/${user.code}\n`)
      return send(res, 204)
    }
    case 'GET /auth/options':
      return send(res, 200, { providers: [], turnstile_site_key: null, email_link: true, school_signup: true })
    case 'POST /auth/email-link': {
      const body = await readBody(req)
      const email = String(body.email ?? '').trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(res, 400, 'email_invalid')
      const user = users[3]
      if (user) user.email = email
      console.log(`\n[mock email] to ${email}: http://localhost:5173/l/EMAIL001?via=email\n`)
      return send(res, 204)
    }
    case 'GET /signup/slug': {
      const slug = url.searchParams.get('slug') ?? ''
      const ok = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/.test(slug)
      const status = !ok ? 'invalid' : takenSlugs.has(slug) ? 'taken' : 'available'
      const suggestions = status === 'available' ? [] : [`${slug}-uy`, `${slug}-mvd`, `club-${slug}`].filter((x) => !takenSlugs.has(x))
      return send(res, 200, { slug, status, suggestions })
    }
    case 'POST /signup/schools': {
      const user = sessionUser(req)
      if (!user) return fail(res, 401, 'unauthenticated')
      if (!user.email) return fail(res, 403, 'email_not_verified')
      const body = await readBody(req)
      const slug = String(body.slug ?? '')
      if (body.accept_terms !== true) return fail(res, 400, 'terms_required')
      if (takenSlugs.has(slug)) {
        send(res, 409, { error: { code: 'slug_taken', message: 'slug_taken', details: { suggestions: [`${slug}-uy`] } } })
        return
      }
      takenSlugs.add(slug)
      const country = body.country === 'AR' ? 'AR' : 'UY'
      const gym: MockGym = {
        id: 100 + user.memberships.length, slug, name: String(body.name ?? ''), color: '#0A6E69', country,
        timezone: String(body.timezone ?? (country === 'AR' ? 'America/Argentina/Buenos_Aires' : 'America/Montevideo')),
        status: 'active', logo_url: null,
      }
      user.memberships.push({ id: 400 + user.memberships.length, role: 'admin', status: 'active', full_name: '', gym })
      return send(res, 201, toMe(user))
    }
    case 'POST /auth/redeem': {
      const body = await readBody(req)
      const code = String(body.code ?? '').toUpperCase()
      if (code === 'MAILGONE') {
        send(res, 410, { error: { code: 'link_used', message: 'link_used', details: { channel: 'email' } } })
        return
      }
      if (code === 'EXPIRED1') return fail(res, 410, 'link_expired')
      if (code === 'USED0001') return fail(res, 410, 'link_used')
      const user = users.find((u) => u.code === code)
      if (!user) return fail(res, 400, 'code_invalid')
      return send(res, 200, toMe(user), {
        'Set-Cookie': `dt_session=mock-${user.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=15552000`,
      })
    }
    case 'POST /auth/logout':
      return send(res, 204, undefined, { 'Set-Cookie': 'dt_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' })
    case 'GET /me': {
      const user = sessionUser(req)
      return user ? send(res, 200, toMe(user)) : fail(res, 401, 'unauthenticated')
    }
    case 'PATCH /me': {
      const user = sessionUser(req)
      if (!user) return fail(res, 401, 'unauthenticated')
      const body = await readBody(req)
      if (body.locale === 'es' || body.locale === 'en') user.locale = body.locale
      return send(res, 200, toMe(user))
    }
    default:
      return fail(res, 404, 'not_found')
  }
}

export function mockApi(): Plugin {
  return {
    name: 'dondeturno-mock-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/v1', (req: IncomingMessage, res: ServerResponse) => {
        void handle(req, res)
      })
    },
  }
}
