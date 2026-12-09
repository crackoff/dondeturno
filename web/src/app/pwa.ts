// Service worker registration. With registerType "autoUpdate" (vite.config.ts), when a new deploy's
// worker takes control, open tabs reload into the new version. Tabs also look for a new deploy every
// hour and whenever they come back to the foreground (an installed PWA can stay open for days).
import { registerSW } from 'virtual:pwa-register'

const CHECK_EVERY_MS = 60 * 60 * 1000

export function startPwa(): void {
  if (!('serviceWorker' in navigator)) return
  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = (): void => {
        if (navigator.onLine) void registration.update().catch(() => undefined)
      }
      setInterval(check, CHECK_EVERY_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })
}
