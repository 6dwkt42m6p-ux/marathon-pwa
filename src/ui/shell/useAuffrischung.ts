// Inhalt: Zeitangabe zu den Daten vom Mac; useAuffrischung liefert den Text für die Kopfzeile oder null.

import { useAbgleich } from '../../lib/syncKopie'

export const standText = (ms: number) =>
  `Stand vom ${new Date(ms).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`

export function useAuffrischung(): string | null {
  const { zustand, geladenAm } = useAbgleich()
  return zustand === 'laedt' && geladenAm !== null ? `${standText(geladenAm)}, wird aktualisiert…` : null
}
