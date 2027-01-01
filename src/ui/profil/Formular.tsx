// Inhalt: Formular aus Feldbeschreibungen (T-351), Prüfung über felder.pruefe.
// Einstieg: default export Formular; Eingabe (ein beschriftetes Feld) auch für Reisen und Pause.

import { useId, useState, type ReactNode } from 'react'
import Knopf from '../bausteine/Knopf'
import type { Grenzen, Werte } from '../../lib/appSettings'
import { localISODate } from '../../lib/strava'
import { entwurfAus, pruefe, sichtbar, TAGE, type Entwurf, type Feld, type Pruefung } from './felder'

interface Props {
  felder: Feld[]
  werte: Werte
  grenzen: Grenzen
  onSpeichern: (p: Pruefung) => void
  onZu: () => void
  /** Weiterer Knopf, etwa zum Zurücknehmen. */
  zusatz?: ReactNode
}

export function Eingabe({ text, einheit, hinweis, fehler, children }: {
  text: string; einheit?: string; hinweis?: string; fehler?: string; children: (a: { 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode
}) {
  const id = useId()
  return (
    <div className="mc-eingabe">
      <label>
        <span>{text}</span>
        <div className="mc-eingabe-zeile">
          {children({ ...(fehler || hinweis ? { 'aria-describedby': id } : {}), ...(fehler ? { 'aria-invalid': true as const } : {}) })}
          {einheit && <span className="mc-m">{einheit}</span>}
        </div>
      </label>
      {(fehler || hinweis) && <div id={id} className={fehler ? 'mc-abgelehnt' : 'mc-m'}>{fehler ?? hinweis}</div>}
    </div>
  )
}

const TEILE = [['h', 'Stunden', 'h'], ['m', 'Minuten', 'min'], ['s', 'Sekunden', 's']] as const

export default function Formular({ felder, werte, grenzen, onSpeichern, onZu, zusatz }: Props) {
  const [e, setE] = useState<Entwurf>(() => entwurfAus(felder, werte))
  const [fehler, setFehler] = useState<Record<string, string>>({})
  const id = useId()
  const setze = (k: string, v: string | boolean) => setE(alt => ({ ...alt, [k]: v }))
  const heute = localISODate(new Date())

  const sende = () => {
    const p = pruefe(felder, e, werte, grenzen, heute)
    setFehler(p.fehler)
    if (!Object.keys(p.fehler).length) onSpeichern(p)
  }

  const zeige = (f: Feld) => {
    if (f.art === 'schalter') {
      return (
        <label key={f.key} className="mc-schalter">
          <input type="checkbox" checked={e[f.key] === true} onChange={x => setze(f.key, x.target.checked)} />
          <span>{f.text}</span>
        </label>
      )
    }
    if (f.art === 'tage') {
      const an = (e[f.key] as string).split(',')
      return (
        <div key={f.key} className="mc-eingabe" role="group" aria-label={f.text} aria-describedby={id + f.key}>
          <span>{f.text}</span>
          <div className="mc-lauftage">
            {TAGE.map(t => (
              <label key={t}>
                <input type="checkbox" checked={an.includes(t)}
                  onChange={x => setze(f.key, TAGE.filter(y => y === t ? x.target.checked : an.includes(y)).join(','))} />
                <span>{t}</span>
              </label>
            ))}
          </div>
          <div id={id + f.key} className={fehler[f.key] ? 'mc-abgelehnt' : 'mc-m'}>{fehler[f.key] ?? f.hilfe}</div>
        </div>
      )
    }
    if (f.art === 'zeit') {
      return (
        <div key={f.key} className="mc-eingabe" role="group" aria-label={f.text}>
          <span>{f.text}</span>
          <div className="mc-eingabe-zeile">
            {TEILE.filter(([t]) => t !== 'h' || !f.ohneStunden).map(([t, name, kurz]) => (
              <label key={t} className="mc-zeitteil">
                <input inputMode="numeric" autoComplete="off" aria-label={`${f.text}, ${name}`} aria-invalid={fehler[f.key] ? true : undefined}
                  aria-describedby={fehler[f.key] ? id + f.key : undefined}
                  value={e[f.key + t] as string} onChange={x => setze(f.key + t, x.target.value)} />
                <span className="mc-m" aria-hidden="true">{kurz}</span>
              </label>
            ))}
          </div>
          {fehler[f.key] && <div id={id + f.key} className="mc-abgelehnt">{fehler[f.key]}</div>}
        </div>
      )
    }
    const wert = e[f.key] as string
    return (
      <Eingabe key={f.key} text={f.text} einheit={f.einheit} hinweis={f.hilfe} fehler={fehler[f.key]}>
        {a => f.art === 'wahl' ? (
          <select {...a} value={wert} onChange={x => setze(f.key, x.target.value)}>
            {!f.optionen!.some(([w]) => w === wert) && <option value={wert}>Bitte wählen</option>}
            {f.optionen!.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
          </select>
        ) : (
          <input {...a} type={f.art === 'datum' ? 'date' : 'text'} autoComplete="off" value={wert} onChange={x => setze(f.key, x.target.value)}
            inputMode={f.art === 'zahl' ? (f.schritt ?? 1) < 1 ? 'decimal' : 'numeric' : undefined} maxLength={f.art === 'text' ? 60 : undefined}
            min={f.datum === 'kommend' ? heute : undefined} max={f.datum === 'vergangen' ? heute : undefined} />
        )}
      </Eingabe>
    )
  }

  return (
    <form className="mc-formular" noValidate onSubmit={x => { x.preventDefault(); sende() }}>
      {felder.filter(f => sichtbar(f, e)).map(zeige)}
      {Object.keys(fehler).length > 0 && <div role="alert" className="mc-abgelehnt">Bitte prüfe die markierten Angaben.</div>}
      <div className="mc-knoepfe">
        <Knopf zweit onClick={onZu}>Abbrechen</Knopf>
        <Knopf type="submit">Speichern</Knopf>
      </div>
      {zusatz}
    </form>
  )
}
