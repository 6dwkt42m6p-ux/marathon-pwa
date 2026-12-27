// Inhalt: Rennergebnis, Schwelle und Schwimmtest (T-351); eigene Schlüssel im Vertrag statt einzelner Profilwerte.

import Knopf from '../bausteine/Knopf'
import Einstellung from './Einstellung'
import Formular from './Formular'
import { LEISTUNG } from './felder'
import { dauerText, tag } from './texte'
import { zahl } from '../../lib/einheitText'
import type { Grenzen, Werte } from '../../lib/appSettings'

const objekt = (v: unknown): Werte | null => v && typeof v === 'object' ? v as Werte : null
const sekunden = (v: unknown) => typeof v === 'number' ? dauerText(v) : ''
const zeile = (...t: (string | false | null | undefined)[]) => t.filter(Boolean).join(' · ')

export default function Leistung({ werte, grenzen }: { werte: Werte; grenzen: Grenzen }) {
  const rennen = objekt(werte.race_result), schwelle = objekt(werte.threshold), css = objekt(werte.css)
  return (
    <>
      <Einstellung titel="Rennergebnis" keys={['race_result']}
        kurz={rennen ? zeile(String(rennen.dist ?? ''), sekunden(rennen.time_sec), tag(rennen.date), typeof rennen.vdot === 'number' && `Formwert ${zahl(rennen.vdot)}`)
          : 'Keins, der Formwert kommt aus deinen Läufen und der Referenz'}>
        {(speichere, zu) => (
          <Formular felder={LEISTUNG.rennergebnis} werte={rennen ?? {}} grenzen={grenzen} onZu={zu}
            onSpeichern={p => speichere(Object.keys(p.changes).length ? { race_result: { date: null, ...p.alle } } : {})}
            zusatz={rennen && <Knopf zweit onClick={() => speichere({ race_result: null })}>Rennergebnis entfernen</Knopf>} />
        )}
      </Einstellung>
      <Einstellung titel="Schwelle" keys={['threshold']}
        kurz={schwelle ? zeile(`Puls ${schwelle.lthr}`, `${sekunden(schwelle.pace_sec)} /km`, 'selbst gesetzt') : 'Automatisch aus deinen Läufen'}>
        {(speichere, zu) => (
          <Formular felder={LEISTUNG.schwelle} grenzen={grenzen} onZu={zu}
            werte={schwelle ? { lthr: schwelle.lthr, threshold_pace_sec: schwelle.pace_sec } : {}}
            onSpeichern={p => speichere(Object.keys(p.changes).length ? { threshold: { lthr: p.alle.lthr, pace_sec: p.alle.threshold_pace_sec } } : {})}
            zusatz={schwelle && <Knopf zweit onClick={() => speichere({ threshold: null })}>Automatisch bestimmen</Knopf>} />
        )}
      </Einstellung>
      <Einstellung titel="Schwimmen" keys={['css_test']}
        kurz={css ? zeile(`${sekunden(typeof css.css_sec === 'number' ? Math.round(css.css_sec) : null)} je 100 m`, tag(css.date)) : 'Noch kein Schwimmtest'}>
        {(speichere, zu) => (
          <Formular felder={LEISTUNG.schwimmtest} werte={{}} grenzen={grenzen} onZu={zu} onSpeichern={p => speichere({ css_test: p.alle })} />
        )}
      </Einstellung>
    </>
  )
}
