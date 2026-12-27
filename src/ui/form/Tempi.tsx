// Inhalt: Karten Deine Tempi und Pulszonen.

import Karte from '../bausteine/Karte'
import Mehr from '../bausteine/Mehr'
import { intervallZeiten, pulsZeilen, tempoZeilen } from '../../lib/leistung'
import { zahl } from '../../lib/einheitText'
import type { SyncedThreshold } from '../../lib/strava'

export function Tempi({ vdot, vdotSynchron, standardwert }: { vdot: number; vdotSynchron: boolean; standardwert: boolean }) {
  return (
    <Karte titel="Deine Tempi">
      {standardwert && <p className="mc-verpflegung">Noch mit Standardwert gerechnet. Bitte im Profil einstellen oder mit dem Mac verbinden.</p>}
      <ul className="mc-tempi">
        {tempoZeilen(vdot).map(z => (
          <li key={z.name}>
            <i className={`mc-z${z.zone}`} />
            <span><b>{z.name}</b><span className="mc-m">{z.zweck}</span></span>
            <span className="mc-n">{z.wert}</span>
          </li>
        ))}
      </ul>
      <p className="mc-m">Pro Kilometer, aus VDOT {zahl(vdot)} ({vdotSynchron ? 'vom Mac berechnet' : 'lokaler Wert'}).</p>
      <Mehr text="Zeiten für Intervalle">
        <dl className="mc-zeilen">
          {intervallZeiten(vdot).map(([m, zeit]) => <div key={m}><dt>{m} m</dt><dd>{zeit} min</dd></div>)}
        </dl>
      </Mehr>
    </Karte>
  )
}

export function Pulszonen({ threshold, maxHr, restHr }: { threshold: SyncedThreshold | null; maxHr: number; restHr: number }) {
  const lthr = threshold?.lthr
  const liste = (zeilen: ReturnType<typeof pulsZeilen>) => (
    <ul className="mc-zonen">
      {zeilen.map((z, i) => (
        <li key={z.name}>
          <b className="mc-n">{i + 1}</b><i className={`mc-z${i + 1}`} />
          <span>{z.name}<span className="mc-m">{z.zusatz}</span></span>
          <span className="mc-n">{z.bereich}</span>
        </li>
      ))}
    </ul>
  )
  return (
    <Karte titel="Pulszonen">
      {liste(pulsZeilen(lthr, maxHr, restHr))}
      <p className="mc-m">{lthr
        ? `Aus deinem Schwellenpuls ${Math.round(lthr)} (Friel).${threshold.is_fallback ? ' Er ist nur geschätzt; ein Testlauf macht die Zonen genauer.' : ''}`
        : 'Nach Karvonen aus Maximal- und Ruhepuls.'}</p>
      {!!lthr && <Mehr text="Zonen nach Karvonen">{liste(pulsZeilen(null, maxHr, restHr))}</Mehr>}
    </Karte>
  )
}
