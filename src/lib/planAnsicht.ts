// Inhalt: Wochen und Tage der neuen Ansicht — Plan und Gelaufenes nebeneinander (T-347).
// Einstieg: wochenListe (alle Wochen, auch ohne Plan), wochenTage (Einträge je Tag), phasenGruppen.
// Regeln: nur Zuordnung für die Anzeige, keine Trainingsrechnung; Wochen ohne Plan bleiben leer (plan = null).

import { isRolleSession, syncedSessionsForTag } from './plan'
import { mondayOf, localISODate, type ActivitySummary } from './strava'
import type { SyncedPlan, SyncedPlanSession, SyncedPlanWeek } from './githubSync'

export const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const MAX_ZURUECK = 104

export interface Woche {
  montag: string
  plan: SyncedPlanWeek | null
  geplant: number | null
  gelaufen: number | null  // Lauf-km; null = Zukunft oder keine Aktivitätsdaten so weit zurück
  zeit: 'vergangen' | 'laufend' | 'kommend'
}

export type Status = 'erledigt' | 'zusaetzlich' | 'ausgefallen' | 'offen' | 'heute' | 'geplant'

export interface Eintrag {
  key: string  // `<Tag>-<Nr. am Tag>`, Teil der Adresse
  tag: string
  datum: Date
  session: SyncedPlanSession | null
  akt: ActivitySummary | null
  status: Status
}

export interface PlanTag { tag: string; datum: Date; heute: boolean; eintraege: Eintrag[] }

const tagNach = (montag: string, n: number) => {
  const d = new Date(`${montag}T00:00:00`)
  d.setDate(d.getDate() + n)
  return d
}
const datenBeginn = (acts: ActivitySummary[]) => acts.length ? localISODate(new Date(Math.min(...acts.map(a => a.date.getTime())))) : null

export function wochenListe(plan: SyncedPlan | null, acts: ActivitySummary[], jetzt = new Date()): Woche[] {
  const heute = localISODate(mondayOf(jetzt))
  const imPlan = new Map((plan?.weeks ?? []).map(w => [w.week_start, w]))
  const ab = datenBeginn(acts)
  const abMontag = ab ? localISODate(mondayOf(new Date(`${ab}T00:00:00`))) : null
  const marken = [heute, ...imPlan.keys(), ...(abMontag ? [abMontag] : [])].sort()
  const fruehestens = localISODate(tagNach(heute, -7 * MAX_ZURUECK))
  const km = new Map<string, number>()
  for (const a of acts) {
    if (a.actType !== 'run') continue
    const m = localISODate(mondayOf(a.date))
    km.set(m, (km.get(m) ?? 0) + a.distanceKm)
  }
  const liste: Woche[] = []
  for (let m = marken[0] > fruehestens ? marken[0] : fruehestens; m <= marken[marken.length - 1]; m = localISODate(tagNach(m, 7))) {
    const w = imPlan.get(m) ?? null
    liste.push({
      montag: m,
      plan: w,
      geplant: w ? w.planned_km : null,
      gelaufen: m <= heute && abMontag && m >= abMontag ? Math.round((km.get(m) ?? 0) * 10) / 10 : null,
      zeit: m < heute ? 'vergangen' : m === heute ? 'laufend' : 'kommend',
    })
  }
  return liste
}

/** Aktivität, die zur Einheit passt: Rad zur Rolle bzw. Einheit ohne Strecke, Lauf zur Laufeinheit. */
function passt(s: SyncedPlanSession, a: ActivitySummary): boolean {
  if (isRolleSession(s)) return a.actType === 'ride'
  if (s.km === null && /Aerob/.test(s.typ)) return a.actType === 'ride'
  if (/aktiv/.test(s.typ)) return a.actType === 'hike'
  return a.actType === 'run'
}

export function wochenTage(woche: Woche, acts: ActivitySummary[], jetzt = new Date()): PlanTag[] {
  const heute = localISODate(jetzt)
  const ab = datenBeginn(acts)
  return WOCHENTAGE.map((tag, i) => {
    const datum = tagNach(woche.montag, i)
    const iso = localISODate(datum)
    const frei = acts.filter(a => localISODate(a.date) === iso).sort((a, b) => a.date.getTime() - b.date.getTime())
    const sessions = woche.plan ? syncedSessionsForTag(woche.plan, tag) : []
    const eintraege: Omit<Eintrag, 'key'>[] = sessions.map(session => {
      const kandidaten = frei.filter(a => passt(session, a))
      const soll = session.km ?? 0
      const akt = kandidaten.sort((a, b) => Math.abs(a.distanceKm - soll) - Math.abs(b.distanceKm - soll))[0] ?? null
      if (akt) frei.splice(frei.indexOf(akt), 1)
      const status: Status = akt ? 'erledigt' : iso === heute ? 'heute' : iso > heute ? 'geplant' : ab && iso >= ab ? 'ausgefallen' : 'offen'
      return { tag, datum, session, akt, status }
    })
    for (const akt of frei) eintraege.push({ tag, datum, session: null, akt, status: 'zusaetzlich' })
    return { tag, datum, heute: iso === heute, eintraege: eintraege.map((e, n) => ({ ...e, key: `${tag}-${n}` })) }
  })
}

export const phaseName = (phase: string) => phase.split('(')[0].trim()
export const phaseText = (phase: string) => phase.replace(/\s*\(([^)]*)\)/g, ' · $1')

export function phasenGruppen(wochen: Woche[]): { name: string; wochen: Woche[] }[] {
  const gruppen: { name: string; wochen: Woche[] }[] = []
  for (const w of wochen) {
    const name = w.plan ? phaseName(w.plan.phase) : 'Ohne gespeicherten Plan'
    const letzte = gruppen[gruppen.length - 1]
    if (letzte?.name === name) letzte.wochen.push(w)
    else gruppen.push({ name, wochen: [w] })
  }
  return gruppen
}

/** Einordnung der Form (Belastung langfristig minus kurzfristig), Grenzen wie im Formverlauf. */
export function tsbStufe(tsb: number): 'ueberlastet' | 'aufbau' | 'fit' | 'rennform' {
  return tsb < -30 ? 'ueberlastet' : tsb < 0 ? 'aufbau' : tsb <= 20 ? 'fit' : 'rennform'
}
