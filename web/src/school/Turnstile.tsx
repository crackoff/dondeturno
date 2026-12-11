// Cloudflare Turnstile without an npm package: the script is loaded on demand from Cloudflare (allowed by the
// server's CSP when DT_TURNSTILE_SITE_KEY is set) and the widget is rendered explicitly.
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { schoolT as t } from '@/i18n/school'

interface TurnstileOptions {
  sitekey: string
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
  language: string
  theme: 'auto'
  appearance: 'always' | 'interaction-only'
}

interface TurnstileApi {
  render: (el: HTMLElement, opts: TurnstileOptions) => string
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!loading) {
    loading = new Promise<TurnstileApi>((resolve, reject) => {
      const s = document.createElement('script')
      s.src = SCRIPT_SRC
      s.async = true
      s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')))
      s.onerror = () => {
        loading = null
        s.remove()
        reject(new Error('turnstile failed to load'))
      }
      document.head.appendChild(s)
    })
  }
  return loading
}

export interface TurnstileProps {
  siteKey: string
  /** The token, or "" when it expired or failed. Tokens are single use: change `resetKey` after each submit. */
  onToken: (token: string) => void
  resetKey?: number
  /** interaction-only: shown only when Cloudflare asks the person to click (sign-in form). */
  appearance?: 'always' | 'interaction-only'
  className?: string
}

export function Turnstile({ siteKey, onToken, resetKey = 0, appearance = 'always', className }: TurnstileProps): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  const onTokenRef = useRef(onToken)
  // The script did not load (offline, blocked): "Reintentar" loads it again; no token until then.
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    onTokenRef.current = onToken
  })

  useEffect(() => {
    let id: string | undefined
    let cancelled = false
    onTokenRef.current('')
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !box.current) return
        id = ts.render(box.current, {
          sitekey: siteKey,
          callback: (token) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(''),
          'error-callback': () => onTokenRef.current(''),
          language: 'es',
          theme: 'auto',
          appearance,
        })
      })
      .catch(() => {
        onTokenRef.current('')
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (id && window.turnstile) window.turnstile.remove(id)
    }
  }, [siteKey, resetKey, appearance, attempt])

  return (
    <>
      <div ref={box} className={className} />
      {failed && (
        <div role="alert" className="flex items-center justify-center gap-2 text-[13px] text-dng">
          {t('captcha.loadError')}
          <button
            type="button"
            className="h-9 rounded-[10px] border border-bd bg-sf px-3 text-[13px] font-semibold text-tx"
            onClick={() => {
              setFailed(false)
              setAttempt((n) => n + 1)
            }}
          >
            {t('captcha.retry')}
          </button>
        </div>
      )}
    </>
  )
}
