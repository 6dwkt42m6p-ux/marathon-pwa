// Inhalt: Banner über dem Bereich: offline, Daten vom Mac nicht frisch bestätigt.

import { useAbgleich } from '../../lib/syncKopie'
import { standText } from './useAuffrischung'

export default function Hinweise({ online }: { online: boolean }) {
  const { zustand, geladenAm } = useAbgleich()
  const stand = zustand === 'alt' && geladenAm !== null ? standText(geladenAm) : null
  if (online && !stand) return null
  return (
    <div className="mc-hinweis" role="status">
      {!online && 'Offline. Strava-Sync nicht verfügbar. '}
      {stand && `Plan und Daten vom Mac: ${stand}.`}
    </div>
  )
}
