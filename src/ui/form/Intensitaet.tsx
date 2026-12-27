// Inhalt: Karte Intensität — Anteile locker, mittel, hart der letzten 12 Wochen.

import Karte from '../bausteine/Karte'
import Anteil from '../bausteine/Anteil'
import Mehr from '../bausteine/Mehr'
import type { AnalysisData } from '../../components/analysis/useAnalysisData'

export default function Intensitaet({ intDist }: { intDist: AnalysisData['intDist'] }) {
  if (!intDist?.hasData) {
    return <Karte titel="Intensität, letzte 12 Wochen"><p>Dafür braucht es Läufe mit Pulsmessung.</p></Karte>
  }
  const t = intDist.totals
  const teile = [
    { name: 'Locker', wert: t.easyPct, min: t.easyMin, ziel: 'Ziel ab 80 %', farbe: 'mc-z2' },
    { name: 'Mittel', wert: t.greyPct, min: t.greyMin, ziel: 'Ziel unter 15 %', farbe: 'mc-z3' },
    { name: 'Hart', wert: t.qualityPct, min: t.qualityMin, ziel: 'Ziel um 20 %', farbe: 'mc-z4' },
  ]
  return (
    <Karte titel="Intensität, letzte 12 Wochen">
      <Anteil name="Intensität der letzten 12 Wochen" teile={teile} />
      <ul className="mc-legendeliste">
        {teile.map(z => (
          <li key={z.name}>
            <i className={z.farbe} /><span>{z.name}</span>
            <span className="mc-m">{z.ziel}</span><span className="mc-n">{Math.round(z.wert)} %</span>
          </li>
        ))}
      </ul>
      {intDist.warning && <p className="mc-verpflegung">{intDist.warning}</p>}
      <Mehr>
        <p className="mc-m">{teile.map(z => `${z.name} ${Math.round(z.min)} min`).join(' · ')}</p>
        <p className="mc-m">{intDist.totalCount > 0
          ? `${intDist.histCount} von ${intDist.totalCount} Läufen sekundengenau (vom Mac), der Rest nach Durchschnittspuls. Nur Läufe mit Pulsmessung zählen.`
          : 'Einteilung nach Durchschnittspuls. Nur Läufe mit Pulsmessung zählen.'}</p>
      </Mehr>
    </Karte>
  )
}
