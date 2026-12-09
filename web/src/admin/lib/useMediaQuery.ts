import { useCallback, useSyncExternalStore } from 'react'

/** Live `matchMedia` result. Without `matchMedia` (tests, old browsers) it answers `fallback`. */
export function useMediaQuery(query: string, fallback = true): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => undefined
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    [query],
  )
  const get = (): boolean =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : fallback
  return useSyncExternalStore(subscribe, get, () => fallback)
}

/** Tailwind `md` and up: sidebar layout with centered popups; below it, phone layout with bottom sheets. */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 768px)')
}
