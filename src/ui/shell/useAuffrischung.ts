// Inhalt: Zeitangabe zu den Daten vom Mac; useAuffrischung liefert den Text für die Kopfzeile oder null.

import { zeitText } from '../../lib/macLauf'
import { useAbgleich } from '../../lib/syncKopie'

export const standText = (ms: number) => `Stand vom ${zeitText(ms)}`

export function useAuffrischung(): string | null {
  const { zustand, geladenAm } = useAbgleich()
  return zustand === 'laedt' && geladenAm !== null ? `${standText(geladenAm)}, wird aktualisiert…` : null
}
