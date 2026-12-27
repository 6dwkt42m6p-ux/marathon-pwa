// Inhalt: Nächste Prüfpunkte (Testläufe, höchste Woche, Rennen) für Heute und Form.

import { datum } from '../bausteine/format'
import { inTagen } from './kopf'
import { wochenTage, type Renntermin, type Woche } from '../../lib/planAnsicht'
import { einheitTitel, zahl } from '../../lib/einheitText'
import { daysUntil } from '../../lib/plan'
import { localISODate, type ActivitySummary } from '../../lib/strava'
import { resolvePreRaceEnabled, type AppSettings } from '../../lib/storage'

export interface Pruefpunkt { text: string; wann: string; montag?: string; test?: Date }

export function pruefpunkte(wochen: Woche[], acts: ActivitySummary[], termine: Renntermin[], settings: AppSettings,
  syncSettings: Record<string, unknown> | null): Pruefpunkt[] {
  const jetzt = new Date()
  const heuteIso = localISODate(jetzt)
  const punkte: Pruefpunkt[] = []
  for (const w of wochen.filter(x => x.plan && x.zeit !== 'vergangen')) {
    for (const t of wochenTage(w, acts, jetzt, termine)) {
      for (const e of t.eintraege) {
        if (e.session && /Test/.test(e.session.typ) && !e.akt && localISODate(t.datum) >= heuteIso && punkte.length < 2) {
          punkte.push({ text: einheitTitel(e.session), wann: datum(t.datum), montag: w.montag, test: t.datum })
        }
      }
    }
  }
  const spitze = wochen.filter(w => w.plan && w.zeit !== 'vergangen' && w.geplant).sort((a, b) => b.geplant! - a.geplant!)[0]
  if (spitze) punkte.push({ text: `Höchste Woche, ${zahl(spitze.geplant!)} km`, wann: `ab ${datum(new Date(`${spitze.montag}T00:00:00`))}`, montag: spitze.montag })
  const rennTermine = [
    ...(resolvePreRaceEnabled(settings.preRaceEnabled, syncSettings) ? [{ typ: settings.raceType1, tag: settings.raceDate1 }] : []),
    { typ: settings.raceType2, tag: settings.raceDate2 },
  ]
  for (const r of rennTermine) {
    const tag = new Date(`${r.tag}T00:00:00`)
    const tageBis = daysUntil(tag, jetzt)
    if (Number.isNaN(tageBis)) continue
    punkte.push({
      text: r.typ === 'hm' ? 'Halbmarathon' : 'Marathon',
      wann: `${datum(tag, { day: 'numeric', month: 'short', year: 'numeric' })} · ${tageBis < 0 ? 'absolviert' : inTagen(tageBis)}`,
    })
  }
  return punkte
}
