// Inhalt: Karte je Rennen — Ziel, heutiger Stand, Prognosebereich und Machbarkeit.

import Karte from '../bausteine/Karte'
import Mehr from '../bausteine/Mehr'
import { zahl } from '../../lib/einheitText'
import type { rennLage } from '../../lib/leistung'
import { lang, uhr, vorzeichen } from './texte'

/** Die Sätze aus lib/vdot schreiben Dezimalpunkte; hier gilt das Komma. */
const mitKomma = (s: string) => s.replace(/(\d)\.(\d)/g, '$1,$2')

export default function Prognose({ name, zielSec, vdot, lage, vorbei }: {
  name: string
  zielSec: number
  vdot: number
  lage: ReturnType<typeof rennLage>
  vorbei: boolean
}) {
  const { pred, heuteSec, machbar, wochen, zielVdot, tag } = lage
  if (vorbei) {
    return (
      <Karte titel={name}>
        <p className="mc-m">{lang(tag)}</p>
        <p>Dieses Rennen ist vorbei. Das neue Datum trägst du im Profil ein.</p>
      </Karte>
    )
  }
  // Balken: Prognosebereich mit Rand, damit Ziel und Stand immer darauf liegen.
  const werte = pred.predictedSec == null ? [] : [pred.rangeLowSec!, pred.rangeHighSec!, zielSec, heuteSec!]
  const min = Math.min(...werte), max = Math.max(...werte)
  const rand = (max - min) * 0.1
  const lage_ = (s: number) => `${(s - min + rand) / (max - min + 2 * rand) * 100}%`
  return (
    <Karte titel={name}>
      <p className="mc-m">{lang(tag)} · {wochen} Wochen</p>
      <div className="mc-paar">
        <div className="mc-kennzahl mc-gross"><div className="mc-n">{uhr(zielSec)}</div><div className="mc-m">Ziel</div></div>
        <div className="mc-kennzahl mc-gross"><div className="mc-n">{heuteSec == null ? '—' : uhr(heuteSec)}</div><div className="mc-m">heutiger Stand</div></div>
      </div>
      {pred.predictedSec == null ? <p className="mc-m">Für eine Prognose gibt es noch zu wenige Daten.</p> : (
        <>
          <div className="mc-prognose" role="img"
            aria-label={`Prognose zum Renntag ${uhr(pred.predictedSec)}, Bereich ${uhr(pred.rangeLowSec!)} bis ${uhr(pred.rangeHighSec!)}, heutiger Stand ${uhr(heuteSec!)}, Ziel ${uhr(zielSec)}`}>
            <span className="bereich" style={{ left: lage_(pred.rangeLowSec!), right: `calc(100% - ${lage_(pred.rangeHighSec!)})` }} />
            <span className="stand" style={{ left: lage_(heuteSec!) }} />
            <span className="ziel" style={{ left: lage_(zielSec) }} />
          </div>
          <div className="mc-zwischen mc-m"><span>{uhr(pred.rangeLowSec!, false)}</span><span>{uhr(pred.rangeHighSec!, false)}</span></div>
          <p>Prognose zum Renntag: {uhr(pred.predictedSec)}. Weiß markiert den heutigen Stand, Orange das Ziel. Die Prognose ist
            {pred.confidence === 'hoch' ? ' recht sicher' : pred.confidence === 'mittel' ? ' mäßig sicher' : ' noch unsicher'}.</p>
        </>
      )}
      <p><strong>{machbar.rating}.</strong> {mitKomma(machbar.message)}</p>
      <Mehr>
        <p className="mc-m">VDOT heute {zahl(vdot)}, für das Ziel {zahl(zielVdot)} ({vorzeichen(machbar.delta)}).</p>
        {pred.notes.map((n, i) => <p key={i} className="mc-m">{mitKomma(n)}</p>)}
      </Mehr>
    </Karte>
  )
}
