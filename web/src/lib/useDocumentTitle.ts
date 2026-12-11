import { useEffect } from 'react'

const DEFAULT_TITLE = 'DondeTurno'

/** Sets `document.title` while the calling page is mounted (the default title comes back on leave). */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title
    return () => {
      document.title = DEFAULT_TITLE
    }
  }, [title])
}
