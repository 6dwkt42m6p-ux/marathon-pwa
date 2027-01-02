// Inhalt: Banner über dem Bereich: offline, Daten vom Mac nicht frisch bestätigt, automatischer Abgleich gescheitert.

import { useAbgleich } from '../../lib/syncKopie'
import { useAutoFehler } from '../../lib/autoFehler'
import { fehlerText } from '../../lib/fehlerText'
import { standText } from './useAuffrischung'

export default function Hinweise({ online }: { online: boolean }) {
  const { zustand, geladenAm, fehler } = useAbgleich()
  const auto = useAutoFehler()
  const alt = zustand === 'alt'
  const stand = alt && geladenAm !== null ? `${standText(geladenAm)}.` : 'Nicht geladen.'
  const zeilen = [
    !online && 'Offline. Strava-Sync nicht verfügbar.',
    alt && (online || geladenAm !== null) && `Plan und Daten vom Mac: ${stand}${online ? ` ${fehlerText(fehler)}` : ''}`,
    // Offline erklärt sich der Rest von selbst.
    online && 'strava' in auto && `Neue Aktivitäten nicht geladen. ${fehlerText(auto.strava)}`,
    online && !alt && 'versand' in auto && `Deine Änderungen sind noch nicht an den Mac gesendet. ${fehlerText(auto.versand)}`,
  ].filter(Boolean)
  if (!zeilen.length) return null
  return <div className="mc-hinweis" role="status"><div>{zeilen.map(z => <div key={String(z)}>{z}</div>)}</div></div>
}
