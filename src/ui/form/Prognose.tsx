// Inhalt: Karte je Rennen — Ziel, heutiger Stand, Prognosebereich und Machbarkeit.

import Karte from '../bausteine/Karte'
import Mehr from '../bausteine/Mehr'
import { zahl } from '../../lib/einheitText'
import type { rennLage, RenntagsPrognose } from '../../lib/leistung'
import { lang, uhr, vorzeichen } from './texte'

/** Die Sätze aus lib/vdot schreiben Dezimalpunkte; hier gilt das Komma. */
const mitKomma = (s: string) => s.replace(/(\d)\.(\d)/g, '$1,$2')

export default function Prognose({ name, zielSec, vdot, lage, vorbei, ausPlan }: {
  name: string
  zielSec: number
  vdot: number
  lage: ReturnType<typeof rennLage>
  vorbei: boolean
  /** Prognose des Plans zu genau diesem Rennen; ersetzt die eigene samt Spanne und Hinweisen. */
  ausPlan: RenntagsPrognose | null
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
  const prognose = ausPlan ? ausPlan.sec : pred.predictedSec
  const bereich = ausPlan ? ausPlan.spanne : pred.predictedSec == null ? null : [pred.rangeLowSec!, pred.rangeHighSec!]
  const werte = bereich && heuteSec != null ? [...bereich, zielSec, heuteSec] : []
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
      {prognose == null ? <p className="mc-m">Für eine Prognose gibt es noch zu wenige Daten.</p> : (
        <>
          {bereich && heuteSec != null && (
            <>
              <div className="mc-prognose" role="img"
                aria-label={`Prognose zum Renntag ${uhr(prognose)}, Bereich ${uhr(bereich[0])} bis ${uhr(bereich[1])}, heutiger Stand ${uhr(heuteSec)}, Ziel ${uhr(zielSec)}`}>
                <span className="bereich" style={{ left: lage_(bereich[0]), right: `calc(100% - ${lage_(bereich[1])})` }} />
                <span className="stand" style={{ left: lage_(heuteSec) }} />
                <span className="ziel" style={{ left: lage_(zielSec) }} />
              </div>
              <p className="mc-m">Bereich {uhr(bereich[0], false)} bis {uhr(bereich[1], false)}</p>
            </>
          )}
          <p>Prognose zum Renntag: {uhr(prognose)}{ausPlan && ', vom Mac berechnet'}.
            {bereich && ' Blau zeigt den Bereich, Weiß den heutigen Stand, Orange das Ziel.'}
            {!ausPlan && ` Die Prognose ist ${pred.confidence === 'hoch' ? 'recht sicher' : pred.confidence === 'mittel' ? 'mäßig sicher' : 'noch unsicher'}.`}</p>
        </>
      )}
      <p><strong>{machbar.rating}.</strong> {mitKomma(machbar.message)}</p>
      <Mehr>
        <p className="mc-m">VDOT heute {zahl(vdot)}, für das Ziel {zahl(zielVdot)} ({vorzeichen(machbar.delta)}).</p>
        {!ausPlan && pred.notes.map((n, i) => <p key={i} className="mc-m">{mitKomma(n)}</p>)}
      </Mehr>
    </Karte>
  )
}
