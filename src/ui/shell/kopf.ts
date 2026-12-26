// Inhalt: Überschrift und Unterzeile je Bereich.

import { daysUntil } from '../../lib/plan'
import type { AppSettings } from '../../lib/storage'
import type { Bereich } from './route'

export const BEREICHE: { id: Bereich; text: string }[] = [
  { id: 'heute', text: 'Heute' },
  { id: 'plan', text: 'Plan' },
  { id: 'einheiten', text: 'Einheiten' },
  { id: 'form', text: 'Form' },
  { id: 'profil', text: 'Profil' },
]

export function naechstesRennen(s: AppSettings, jetzt = new Date()) {
  return [
    ...(s.preRaceEnabled ? [{ typ: s.raceType1, tag: s.raceDate1 }] : []),
    { typ: s.raceType2, tag: s.raceDate2 },
  ]
    .map(r => ({ name: r.typ === 'hm' ? 'Halbmarathon' : 'Marathon', datum: new Date(`${r.tag}T00:00:00`) }))
    .map(r => ({ ...r, tage: daysUntil(r.datum, jetzt) }))
    .filter(r => r.tage >= 0)
    .sort((a, b) => a.tage - b.tage)[0]
}

export const inTagen = (tage: number) => tage === 0 ? 'heute' : tage === 1 ? 'morgen' : `in ${tage} Tagen`

export function unterzeile(bereich: Bereich, s: AppSettings, jetzt = new Date()): string {
  const rennen = naechstesRennen(s, jetzt)
  if (bereich === 'heute') {
    const heute = jetzt.toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'short' })
    return rennen ? `${heute} · ${rennen.name} ${inTagen(rennen.tage)}` : heute
  }
  if (bereich === 'plan') {
    return rennen ? `${rennen.name}, ${rennen.datum.toLocaleDateString('de-AT', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Trainingsplan'
  }
  return { einheiten: 'Deine letzten 14 Aktivitäten', form: 'Leistung, Belastung und Tempi', profil: 'Rennen, Training, Verbindungen' }[bereich]
}
