// Paddle.js v2, loaded from Paddle's CDN on demand (there is no npm package to bundle) and initialized
// once per page. The checkout is only the payment form: the logo turns on when Paddle's webhook reaches
// the server, never because of something the browser reports.
import type { Schemas } from '@/api/types'
import type { Locale } from '@/i18n/core'

export const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js'

export type BillingConfig = Schemas['BillingConfig']

/** Checkout event from Paddle.js (`checkout.loaded`, `checkout.completed`, `checkout.closed`, `checkout.error`…). */
export interface PaddleEvent {
  name?: string
  type?: string
  data?: unknown
}

type Theme = 'light' | 'dark'

interface CheckoutSettings {
  displayMode?: 'overlay'
  locale?: string
  theme?: Theme
}

interface CheckoutOpenOptions {
  items?: { priceId: string; quantity: number }[]
  transactionId?: string
  customData?: Record<string, string>
  customer?: { email: string }
  settings?: CheckoutSettings
}

export interface PaddleJs {
  Environment: { set: (env: 'sandbox') => void }
  Initialize: (options: { token: string; eventCallback?: (event: PaddleEvent) => void; checkout?: { settings?: CheckoutSettings } }) => void
  Checkout: { open: (options: CheckoutOpenOptions) => void; close: () => void }
}

declare global {
  interface Window {
    Paddle?: PaddleJs
  }
}

export class PaddleUnavailableError extends Error {
  constructor() {
    super('paddle_unavailable')
    this.name = 'PaddleUnavailableError'
  }
}

let script: Promise<PaddleJs> | null = null
let initialized = false
const listeners = new Set<(event: PaddleEvent) => void>()

function theme(): Theme {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function loadScript(): Promise<PaddleJs> {
  if (window.Paddle) return Promise.resolve(window.Paddle)
  script ??= new Promise<PaddleJs>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = PADDLE_JS
    el.async = true
    el.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new PaddleUnavailableError()))
    el.onerror = () => {
      script = null // let a later click try again
      el.remove()
      reject(new PaddleUnavailableError())
    }
    document.head.appendChild(el)
  })
  return script
}

/**
 * Loads and initializes Paddle.js. On a page opened with `?_ptxn=txn_…` (Paddle's payment links),
 * initializing is enough: Paddle.js opens that transaction's checkout by itself.
 */
export async function loadPaddle(config: BillingConfig, locale: Locale = 'es'): Promise<PaddleJs> {
  if (!config.enabled || !config.client_token) throw new PaddleUnavailableError()
  const paddle = await loadScript()
  if (!initialized) {
    if (config.environment === 'sandbox') paddle.Environment.set('sandbox')
    paddle.Initialize({
      token: config.client_token,
      eventCallback: (event) => listeners.forEach((fn) => fn(event)),
      checkout: { settings: { displayMode: 'overlay', locale, theme: theme() } },
    })
    initialized = true
  }
  return paddle
}

/** Whether Paddle.js was already initialized in this page load (it opens `_ptxn` only while initializing). */
export function paddleInitialized(): boolean {
  return initialized
}

/** Subscribes to checkout events; returns the unsubscribe function. */
export function onPaddleEvent(fn: (event: PaddleEvent) => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function eventName(event: PaddleEvent): string {
  return event.name ?? event.type ?? ''
}

function eventData(event: PaddleEvent): Record<string, unknown> | null {
  return event.data && typeof event.data === 'object' ? (event.data as Record<string, unknown>) : null
}

/** The checkout's `customData` (`gym_id`, `user_id`, `dt_sig`), when the event carries it. */
export function eventCustomData(event: PaddleEvent): Record<string, unknown> | null {
  const cd = eventData(event)?.custom_data
  return cd && typeof cd === 'object' ? (cd as Record<string, unknown>) : null
}

/** The checkout's transaction (`txn_…`), when the event carries it. */
export function eventTransactionId(event: PaddleEvent): string | null {
  const id = eventData(event)?.transaction_id
  return typeof id === 'string' ? id : null
}

export interface LogoCheckout {
  customData: Record<string, string>
  email?: string | null
}

/**
 * Opens the overlay checkout for the yearly logo price. `stillWanted` is asked once Paddle.js has loaded: if the
 * admin has left the school that asked, nothing opens. Resolves to whether the checkout was opened.
 */
export async function openLogoCheckout(config: BillingConfig, checkout: LogoCheckout, stillWanted: () => boolean = () => true): Promise<boolean> {
  if (!config.price_id) throw new PaddleUnavailableError()
  const paddle = await loadPaddle(config)
  if (!stillWanted()) return false
  paddle.Checkout.open({
    items: [{ priceId: config.price_id, quantity: 1 }],
    customData: checkout.customData,
    ...(checkout.email ? { customer: { email: checkout.email } } : {}),
    settings: { displayMode: 'overlay', locale: 'es', theme: theme() },
  })
  return true
}

/** Opens the checkout of an existing transaction again (`/pago` after the person closed it). */
export async function openTransaction(config: BillingConfig, transactionId: string, locale: Locale): Promise<void> {
  const paddle = await loadPaddle(config, locale)
  paddle.Checkout.open({ transactionId, settings: { displayMode: 'overlay', locale, theme: theme() } })
}
