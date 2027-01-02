// Inhalt: Banner über dem Bereich: offline, Daten vom Mac nicht frisch bestätigt, automatischer Abgleich gescheitert.
//   Eigener Kasten: Zustand des Hintergrundlaufs am Mac, mit Weg ins Profil (T-366).

import { useAbgleich } from '../../lib/syncKopie'
import { useAutoFehler } from '../../lib/autoFehler'
import { fehlerText } from '../../lib/fehlerText'
import { macHinweis } from '../../lib/macLauf'
import Knopf from '../bausteine/Knopf'
import { standText } from './useAuffrischung'

export default function Hinweise({ online, onProfil }: { online: boolean; onProfil?: () => void }) {
  const { zustand, geladenAm, fehler, mac } = useAbgleich()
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
  const lauf = macHinweis(mac, geladenAm)
  return (
    <>
      {zeilen.length > 0 && <div className="mc-hinweis" role="status"><div>{zeilen.map(z => <div key={String(z)}>{z}</div>)}</div></div>}
      {lauf && (
        <div className="mc-hinweis mc-hinweis-mac" role="status">
          <div>{lauf.zeilen.map(z => <div key={z}>{z}</div>)}</div>
          {lauf.zumProfil && onProfil && <Knopf zweit onClick={onProfil}>Zum Profil</Knopf>}
        </div>
      )}
    </>
  )
}
