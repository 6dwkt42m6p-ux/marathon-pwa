// Inhalt: Media-Query als React-State; Grenze für das breite Layout.

import { useSyncExternalStore } from 'react'

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    melde => {
      const m = window.matchMedia?.(query)
      m?.addEventListener('change', melde)
      return () => m?.removeEventListener('change', melde)
    },
    () => window.matchMedia?.(query).matches ?? false,
  )
}

export const AB_BREIT = '(min-width: 900px)'
