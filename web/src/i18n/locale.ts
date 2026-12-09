// UI language of the student app and the login screens.
// Kept in localStorage so the login screen keeps the language after logout;
// when signed in, the server's `Me.user.locale` wins and changes go through `PATCH /me`
// (see `useChangeLocale` in src/api/me.ts).
import { useEffect, useSyncExternalStore } from 'react'
import { isLocale, type Locale } from './core'

const STORAGE_KEY = 'dt.locale'
const DEFAULT_LOCALE: Locale = 'es'

function readStored(): Locale {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (isLocale(v)) return v
  } catch {
    /* storage unavailable (private mode) */
  }
  return DEFAULT_LOCALE
}

let current: Locale = readStored()
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && isLocale(e.newValue) && e.newValue !== current) {
      current = e.newValue
      emit()
    }
  })
}

export function getLocale(): Locale {
  return current
}

/** Changes the local UI language only (no server call). */
export function setLocalLocale(locale: Locale): void {
  if (locale === current) return
  current = locale
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    /* storage unavailable */
  }
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, getLocale)
}

/** Sets `<html lang>` while the calling screen is mounted (student: user locale, admin: es, platform: en). */
export function useDocumentLang(lang: Locale): void {
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
}
