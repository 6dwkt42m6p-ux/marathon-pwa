// Inhalt: Reisen im Plan (T-351), bis zu vier; gesendet wird immer die ganze Liste.

import { useState } from 'react'
import Knopf from '../bausteine/Knopf'
import Einstellung from './Einstellung'
import { Eingabe } from './Formular'
import { tag } from './texte'
import type { Werte } from '../../lib/appSettings'

interface Reise { type: string; start: string; end: string }

const ARTEN: [string, string][] = [
  ['hochtouren', 'Hochtouren, 25 % der Kilometer'], ['trekking', 'Trekking, 35 % der Kilometer'], ['strand', 'Strand und Erholung, 20 % der Kilometer'],
  ['arbeit', 'Arbeitsreise, 60 % der Kilometer'], ['entlastung', 'Entlastung, Laufen freiwillig'],
]
const MAX = 4
const name = (typ: string) => ARTEN.find(([w]) => w === typ)?.[1].split(',')[0] ?? 'Reise'

const reisen = (v: unknown): Reise[] => (Array.isArray(v) ? v : []).map(r => ({
  type: typeof r?.type === 'string' ? r.type : 'strand', start: r?.start ?? '', end: r?.end ?? '',
}))
const fehlerVon = (r: Reise) => !r.start || !r.end ? 'Bitte Beginn und Ende angeben.' : r.end <= r.start ? 'Das Ende muss nach dem Beginn liegen.' : ''

function Liste({ start, onSpeichern, onZu }: { start: Reise[]; onSpeichern: (r: Reise[]) => void; onZu: () => void }) {
  const [liste, setListe] = useState(() => start.map((r, id) => ({ ...r, id })))
  const [geprueft, setGeprueft] = useState(false)
  const setze = (id: number, neu: Partial<Reise>) => setListe(l => l.map(r => r.id === id ? { ...r, ...neu } : r))
  const sende = () => {
    setGeprueft(true)
    if (!liste.some(fehlerVon)) onSpeichern(liste.map(({ type, start, end }) => ({ type, start, end })))
  }
  return (
    <form className="mc-formular" noValidate onSubmit={x => { x.preventDefault(); sende() }}>
      {!liste.length && <div className="mc-m">Keine Reise eingetragen.</div>}
      {liste.map((r, i) => {
        const nr = `Reise ${i + 1}`, fehler = geprueft ? fehlerVon(r) : ''
        return (
          <fieldset key={r.id} className="mc-reise">
            <legend>{nr}</legend>
            <Eingabe text="Art">{a => (
              <select {...a} aria-label={`Art ${nr}`} value={r.type} onChange={x => setze(r.id, { type: x.target.value })}>
                {ARTEN.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
              </select>
            )}</Eingabe>
            <Eingabe text="Beginn">{a => <input {...a} type="date" aria-label={`Beginn ${nr}`} value={r.start} onChange={x => setze(r.id, { start: x.target.value })} />}</Eingabe>
            <Eingabe text="Ende" fehler={fehler || undefined}>{a => <input {...a} type="date" aria-label={`Ende ${nr}`} value={r.end} min={r.start || undefined} onChange={x => setze(r.id, { end: x.target.value })} />}</Eingabe>
            <button type="button" className="mc-link" aria-label={`${nr} entfernen`} onClick={() => setListe(l => l.filter(x => x.id !== r.id))}>Entfernen</button>
          </fieldset>
        )
      })}
      {liste.length < MAX
        ? <Knopf zweit onClick={() => setListe(l => [...l, { type: 'strand', start: '', end: '', id: Math.max(-1, ...l.map(r => r.id)) + 1 }])}>Reise hinzufügen</Knopf>
        : <div className="mc-m">Mehr als {MAX} Reisen sind nicht möglich.</div>}
      <div className="mc-knoepfe">
        <Knopf zweit onClick={onZu}>Abbrechen</Knopf>
        <Knopf type="submit">Speichern</Knopf>
      </div>
    </form>
  )
}

export default function Reisen({ werte }: { werte: Werte }) {
  const liste = reisen(werte.trips)
  const kurz = liste.map(r => `${name(r.type)} ${tag(r.start)} bis ${tag(r.end)}`).join(' · ') || 'Keine Reise eingetragen'
  return (
    <Einstellung titel="Reisen" kurz={kurz} keys={['trips']}>
      {(speichere, zu) => (
        <Liste start={liste} onZu={zu} onSpeichern={neu => speichere(JSON.stringify(neu) === JSON.stringify(liste) ? {} : { trips: neu })} />
      )}
    </Einstellung>
  )
}
