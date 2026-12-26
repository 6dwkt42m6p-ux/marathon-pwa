// Inhalt: Tageswahl zum Verschieben oder Tauschen einer Einheit; Sperren kommen aus verschiebeRegel.

import { WOCHENTAGE, type PlanTag, type Verschieberegel } from '../../lib/planAnsicht'

interface Props { tage: PlanTag[]; tag: string; regel: Verschieberegel; onWahl: (ziel: string) => void }

export default function Verschieben({ tage, tag, regel, onWahl }: Props) {
  if (regel.sperre !== null) return <div className="mc-m">{regel.sperre}</div>
  const gruende = new Map<string, string[]>()
  for (const [t, grund] of Object.entries(regel.ziele)) gruende.set(grund, [...(gruende.get(grund) ?? []), t])
  return (
    <div className="mc-verschieben">
      <h3>Verschieben auf</h3>
      <div className="mc-m">Liegt dort schon etwas, tauschen beide.</div>
      <div className="mc-tagwahl">
        {WOCHENTAGE.map((t, i) => {
          const belegt = tage[i]?.eintraege.some(e => e.session)
          const grund = regel.ziele[t]
          return (
            <button key={t} type="button" aria-pressed={t === tag} disabled={t === tag || !!grund} onClick={() => onWahl(t)}
              aria-label={grund ? `${t}, gesperrt: ${grund}` : `${t}, ${belegt ? 'mit Einheit' : 'frei'}`}>
              {t}<span className={belegt ? 'mc-punkt' : 'mc-punkt mc-punkt-leer'} />
            </button>
          )
        })}
      </div>
      {gruende.size > 0 && (
        <div className="mc-m">Gesperrt: {[...gruende].map(([grund, t]) => `${t.join(', ')} (${grund})`).join(' · ')}.</div>
      )}
      {regel.hinweis && <div className="mc-m">{regel.hinweis}</div>}
    </div>
  )
}
