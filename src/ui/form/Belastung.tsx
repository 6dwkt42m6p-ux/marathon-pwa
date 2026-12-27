// Inhalt: Karten Belastung (Belastung, Ermüdung, Frische) und Verlauf.

import Karte from '../bausteine/Karte'
import Kennzahl from '../bausteine/Kennzahl'
import Anteil from '../bausteine/Anteil'
import Linie from '../bausteine/Linie'
import Mehr from '../bausteine/Mehr'
import { datum } from '../bausteine/format'
import { tsbStufe } from '../../lib/planAnsicht'
import { zahl } from '../../lib/einheitText'
import type { Load } from '../../lib/leistung'
import { kurz, vorzeichen } from './texte'

const SATZ = {
  ueberlastet: 'Du bist stark ermüdet. Nimm ein bis zwei Tage Umfang zurück.',
  aufbau: 'Du bist im Aufbau und etwas ermüdet. Im Training ist das normal.',
  fit: 'Du bist frisch. Bleib beim Plan.',
  rennform: 'Du bist sehr frisch. Nach einer Pause gilt: mehr Kilometer wie im Plan, nicht schneller.',
}

const HINWEIS = 'Der Verlauf ist auf diesem Gerät berechnet und kann leicht abweichen.'
const ABWEICHEND = 'Der auf diesem Gerät berechnete Verlauf weicht deutlich vom Wert aus dem Plan ab und wird deshalb nicht gezeigt.'

export interface Verlaufspunkt { datum: Date; ctl: number }

/** `geraet`: der letzte Punkt stammt von diesem Gerät, der Planwert ist älter. */
export interface Kurve { punkte: Verlaufspunkt[]; geraet: boolean; abweichend: boolean }

/** `eigen`: Werte kommen aus dem Plan, der Verlauf bleibt die Rechnung dieses Geräts. */
export function Belastung({ load, kurve, eigen }: { load: Load | null; kurve?: Kurve; eigen?: boolean }) {
  if (!load) {
    return <Karte titel="Belastung"><p>Ohne Strava-Daten gibt es noch keine Belastung.</p></Karte>
  }
  const geteilt = load.ctl_run != null && load.ctl_other != null
  return (
    <Karte titel="Belastung">
      <p>{SATZ[tsbStufe(load.tsb)]}</p>
      <div className="mc-drei">
        <Kennzahl wert={zahl(load.ctl)} name="Belastung" zusatz="Schnitt über 6 Wochen" />
        <Kennzahl wert={zahl(load.atl)} name="Ermüdung" zusatz="Schnitt über 7 Tage" />
        <Kennzahl wert={vorzeichen(load.tsb)} name="Frische" zusatz="Belastung minus Ermüdung" />
      </div>
      {geteilt && (
        <>
          <Anteil name="Herkunft der Belastung" teile={[
            { name: 'Laufen', wert: load.ctl_run!, farbe: 'mc-z3' },
            { name: 'Wandern, Rad, Ski', wert: load.ctl_other!, farbe: 'mc-zrest' },
          ]} />
          <div className="mc-zwischen mc-m"><span>Laufen {zahl(load.ctl_run!)}</span><span>Wandern, Rad, Ski {zahl(load.ctl_other!)}</span></div>
        </>
      )}
      {kurve && <Verlauf kurve={kurve} eigen={eigen} />}
      <Mehr text="Was bedeuten die Werte?">
        <p className="mc-m">Belastung (CTL) mittelt deine Trainingslast über 42 Tage, Ermüdung (ATL) über 7 Tage.
          Frische (TSB) ist die Differenz: unter −30 stark ermüdet, bis 0 im Aufbau, bis +20 frisch, darüber sehr frisch.</p>
      </Mehr>
    </Karte>
  )
}

function Verlauf({ kurve, eigen }: { kurve: Kurve; eigen?: boolean }) {
  const { punkte: verlauf, geraet, abweichend } = kurve
  if (abweichend) return <p className="mc-m">{ABWEICHEND}</p>
  const heute = geraet ? 'Heute, auf diesem Gerät' : 'Heute'
  return (
    <>
    <Linie name="Belastung im Zeitverlauf, ein Wert je Woche" format={zahl}
      leer="Für einen Verlauf braucht es Trainingsdaten aus mindestens zwei Wochen."
      punkte={verlauf.map((v, i) => ({
        wert: v.ctl,
        achse: i === verlauf.length - 1 ? 'heute' : datum(v.datum, { month: 'short' }).replace('.', ''),
        text: `${i === verlauf.length - 1 ? heute : kurz(v.datum)}: Belastung ${zahl(v.ctl)}`,
      }))} />
      {eigen && <p className="mc-m">{HINWEIS}</p>}
    </>
  )
}

/** `seit`: erster Tag der Reihe; bleibt stehen, wenn die Kurve wegen Abweichung entfällt. */
export function VerlaufKarte({ kurve, seit, eigen }: { kurve: Kurve; seit?: Date; eigen?: boolean }) {
  if (!seit) return null
  return (
    <Karte titel={`Belastung seit ${datum(seit, { month: 'long' })}`}>
      <Verlauf kurve={kurve} eigen={eigen} />
    </Karte>
  )
}
