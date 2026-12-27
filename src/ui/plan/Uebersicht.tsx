// Inhalt: Alle Wochen nach Trainingsphasen; Antippen öffnet die Woche.

import { phaseText, phasenGruppen, type Woche } from '../../lib/planAnsicht'
import { wochenPhase } from '../../lib/plan'
import { zahl } from '../../lib/einheitText'
import { vonBis } from '../bausteine/format'

const stand = (w: Woche) => w.zeit === 'kommend' ? ''
  : w.gelaufen == null ? 'keine Laufdaten'
  : w.zeit === 'laufend' ? `läuft · ${zahl(w.gelaufen)} km` : `${zahl(w.gelaufen)} km gelaufen`

export default function Uebersicht({ wochen, onWahl }: { wochen: Woche[]; onWahl: (montag: string) => void }) {
  return (
    <>
      {phasenGruppen(wochen).map(g => (
        <section key={g.wochen[0].montag} className="mc-karte mc-phase">
          <h2>{g.name}</h2>
          {g.wochen.map(w => {
            const zusatz = w.plan ? phaseText(wochenPhase(w.plan)).slice(g.name.length).replace(/^ · /, '') : ''
            return (
              <button key={w.montag} type="button" className={w.zeit === 'laufend' ? 'mc-uezeile laufend' : 'mc-uezeile'}
                aria-current={w.zeit === 'laufend' ? 'date' : undefined} onClick={() => onWahl(w.montag)}>
                <span>
                  <span className="mc-eintrag-titel">{w.plan ? `Woche ${w.plan.week_nr}` : 'Ohne Plan'}{zusatz && ` · ${zusatz}`}</span>
                  <span className="mc-m">{vonBis(w.montag)}</span>
                </span>
                <span className="mc-eintrag-mass">
                  <span className="mc-n">{w.geplant != null ? `${zahl(w.geplant)} km` : '–'}</span>
                  <span className="mc-m">{[w.optional > 0 && `bis ${zahl(w.optional)} km optional`, stand(w)].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            )
          })}
        </section>
      ))}
    </>
  )
}
