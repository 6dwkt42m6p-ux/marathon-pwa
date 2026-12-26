// Inhalt: Saisonverlauf — Rahmen geplante km, Fläche gelaufene km; Antippen wählt die Woche.

import type { KeyboardEvent, MouseEvent } from 'react'
import { phaseName, type Woche } from '../../lib/planAnsicht'
import { zahl } from '../../lib/einheitText'
import { datum } from '../bausteine/format'

const phasenKlasse = (w: Woche) => {
  const p = w.plan ? phaseName(w.plan.phase) : ''
  if (/Renn|Halbmarathon|Marathon/.test(p)) return 'mc-p-rennen'
  if (/Tapering/.test(p)) return 'mc-p-taper'
  if (/Peak/.test(p)) return 'mc-p-peak'
  if (/Aufbau/.test(p)) return 'mc-p-aufbau'
  return p ? 'mc-p-basis' : ''
}

export default function Saison({ wochen, index, onWahl }: { wochen: Woche[]; index: number; onWahl: (i: number) => void }) {
  const max = Math.max(1, ...wochen.map(w => Math.max(w.geplant ?? 0, w.gelaufen ?? 0)))
  const w = wochen[index]

  function klick(e: MouseEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    if (r.width) onWahl(Math.min(wochen.length - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * wochen.length))))
  }
  function taste(e: KeyboardEvent) {
    const ziel = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: wochen.length - 1 }[e.key]
    if (ziel === undefined) return
    e.preventDefault()
    onWahl(Math.min(wochen.length - 1, Math.max(0, ziel)))
  }

  // Ein Monatsname je Monatsbeginn; bei vielen Wochen nur jeder zweite.
  const monate = wochen.map((x, i) => ({ i, m: x.montag.slice(0, 7) })).filter(x => x.i === 0 || wochen[x.i - 1].montag.slice(0, 7) !== x.m)
  const sichtbar = monate.filter((x, n) => (monate.length <= 8 || n % 2 === 0) && x.i / wochen.length < 0.93
    && !(n === 0 && monate[1] && monate[1].i < 3))

  return (
    <section className="mc-karte mc-saison">
      <div role="slider" tabIndex={0} aria-label="Saisonverlauf" aria-valuemin={1} aria-valuemax={wochen.length} aria-valuenow={index + 1}
        aria-valuetext={w ? `Woche ab ${datum(new Date(`${w.montag}T00:00:00`), { day: 'numeric', month: 'long', year: 'numeric' })}${w.geplant != null ? `, ${zahl(w.geplant)} km geplant` : ''}` : undefined}
        onClick={klick} onKeyDown={taste}>
        <div className="mc-balken">
          {wochen.map((x, i) => (
            <span key={x.montag} className={`mc-balken-woche ${x.zeit}${i === index ? ' gewaehlt' : ''}`}>
              {x.geplant != null && <i className="soll" style={{ height: `${x.geplant / max * 100}%` }} />}
              {!!x.gelaufen && <i className="ist" style={{ height: `${x.gelaufen / max * 100}%` }} />}
              <b className={phasenKlasse(x)} />
            </span>
          ))}
        </div>
        <div className="mc-monate" aria-hidden="true">
          {sichtbar.map(x => (
            <span key={x.m} style={{ left: `${x.i / wochen.length * 100}%` }}>
              {datum(new Date(`${x.m}-01T00:00:00`), { month: 'short' }).replace('.', '')}
            </span>
          ))}
        </div>
      </div>
      <div className="mc-m mc-legende">Rahmen: geplante km · Fläche: gelaufene km · Farbstreifen: Trainingsphase</div>
    </section>
  )
}
