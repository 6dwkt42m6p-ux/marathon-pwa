// Inhalt: Tageswahl zum Verschieben oder Tauschen einer Einheit.

import { WOCHENTAGE, type PlanTag } from '../../lib/planAnsicht'

export default function Verschieben({ tage, tag, onWahl }: { tage: PlanTag[]; tag: string; onWahl: (ziel: string) => void }) {
  return (
    <div className="mc-verschieben">
      <h3>Verschieben auf</h3>
      <div className="mc-m">Liegt dort schon etwas, tauschen beide.</div>
      <div className="mc-tagwahl">
        {WOCHENTAGE.map((t, i) => {
          const belegt = tage[i]?.eintraege.some(e => e.session)
          return (
            <button key={t} type="button" aria-pressed={t === tag} disabled={t === tag} onClick={() => onWahl(t)}
              aria-label={`${t}, ${belegt ? 'mit Einheit' : 'frei'}`}>
              {t}<span className={belegt ? 'mc-punkt' : 'mc-punkt mc-punkt-leer'} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
