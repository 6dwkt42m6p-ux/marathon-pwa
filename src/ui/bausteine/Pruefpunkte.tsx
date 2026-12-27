// Inhalt: Karte „Nächste Prüfpunkte“; Einträge mit Woche führen in den Plan.

import type { Pruefpunkt } from '../shell/pruefpunkte'

export default function Pruefpunkte({ punkte, onWoche }: { punkte: Pruefpunkt[]; onWoche: (montag: string) => void }) {
  if (!punkte.length) return null
  return (
    <section className="mc-karte mc-punkte">
      <h2>Nächste Prüfpunkte</h2>
      {punkte.map((p, i) => p.montag ? (
        <button key={i} type="button" onClick={() => onWoche(p.montag!)}><span>{p.text}</span><span className="mc-m">{p.wann}</span></button>
      ) : (
        <div key={i}><span>{p.text}</span><span className="mc-m">{p.wann}</span></div>
      ))}
    </section>
  )
}
