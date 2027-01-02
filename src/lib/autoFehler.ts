// Inhalt: letzte Fehler der automatischen Abgleiche (Strava laden, Ausstehendes senden) für den Banner.
// Einstieg: meldeFehler, loeseFehler, useAutoFehler. Anzeige in ui/shell/Hinweise, Text über fehlerText.
// Regeln: importiert nichts aus lib. Von Hand gestartete Aktionen zeigen ihren Fehler selbst.

import { useSyncExternalStore } from 'react'

type Quelle = 'strava' | 'versand'
type Stand = Partial<Record<Quelle, unknown>>

let _stand: Stand = {}
const _hoerer = new Set<() => void>()
const setze = (neu: Stand): void => { _stand = neu; _hoerer.forEach(h => h()) }

export const meldeFehler = (quelle: Quelle, e: unknown): void => setze({ ..._stand, [quelle]: e })
export function loeseFehler(quelle: Quelle): void {
  if (quelle in _stand) { const neu = { ..._stand }; delete neu[quelle]; setze(neu) }
}

const aktuell = (): Stand => _stand
export function useAutoFehler(): Stand {
  return useSyncExternalStore(h => { _hoerer.add(h); return () => { _hoerer.delete(h) } }, aktuell)
}
