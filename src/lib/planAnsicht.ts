// Inhalt: Wochen und Tage der Wochenansicht — Plan und Gelaufenes nebeneinander (T-347).
// Einstieg: wochenListe (alle Wochen, auch ohne Plan), wochenTage (Einträge je Tag), verschiebeRegel, phasenGruppen.
// Regeln: nur Zuordnung für die Anzeige und Sperren beim Verschieben, keine Trainingsrechnung; Wochen ohne Plan bleiben leer (plan = null).

import { isRolleSession, istOptional, optionalKm, pflichtKm, syncedSessionsForTag, wochenPhase } from './plan'
import { mondayOf, localISODate, type ActivitySummary } from './strava'
import type { SyncedPlan, SyncedPlanSession, SyncedPlanWeek } from './githubSync'

export const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const MAX_ZURUECK = 104

export interface Woche {
  montag: string
  plan: SyncedPlanWeek | null
  geplant: number | null   // Wochen-Soll ohne optionale Einheiten (T-354)
  optional: number         // optionale km zusätzlich zum Soll
  gelaufen: number | null  // Lauf-km; null = Zukunft oder keine Aktivitätsdaten so weit zurück
  zeit: 'vergangen' | 'laufend' | 'kommend'
}

export type Status = 'erledigt' | 'zusaetzlich' | 'ausgefallen' | 'optional' | 'offen' | 'heute' | 'geplant'

export interface Eintrag {
  key: string  // `<Tag>-<Nr. am Tag>`, Teil der Adresse
  tag: string
  datum: Date
  session: SyncedPlanSession | null
  akt: ActivitySummary | null
  status: Status
}

export interface PlanTag { tag: string; datum: Date; heute: boolean; eintraege: Eintrag[] }

export interface Renntermin { datum: string; typ: 'hm' | 'marathon' }
const RENN_KM = { hm: 21.1, marathon: 42.2 }
const istRennen = (s: SyncedPlanSession) => s.typ === 'Wettkampf'
/** Einlaufen und Rennen hängen am Renntag. */
const istFest = (s: SyncedPlanSession) => istRennen(s) || s.typ === 'Pre-Race'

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
      geplant: w ? pflichtKm(w) : null,
      optional: w ? optionalKm(w) : 0,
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

export function wochenTage(woche: Woche, acts: ActivitySummary[], jetzt = new Date(), rennen: Renntermin[] = []): PlanTag[] {
  const heute = localISODate(jetzt)
  const ab = datenBeginn(acts)
  return WOCHENTAGE.map((tag, i) => {
    const datum = tagNach(woche.montag, i)
    const iso = localISODate(datum)
    const frei = acts.filter(a => localISODate(a.date) === iso).sort((a, b) => a.date.getTime() - b.date.getTime())
    const sessions = woche.plan ? syncedSessionsForTag(woche.plan, tag) : []
    const renntyp = rennen.find(r => r.datum === iso)?.typ
    const zugeordnet = new Map<SyncedPlanSession, ActivitySummary>()
    // Das Rennen wählt zuerst, sonst bekäme das Einlaufen den einzigen (langen) Lauf.
    for (const session of [...sessions].sort((a, b) => Number(istRennen(b)) - Number(istRennen(a)))) {
      const soll = session.km ?? (istRennen(session) ? renntyp && RENN_KM[renntyp] : 0)
      const abstand = (a: ActivitySummary, km: number) => Math.abs(a.distanceKm - km)
      // Rennen ohne bekannte Distanz: der längste Lauf.
      let akt: ActivitySummary | undefined = frei.filter(a => passt(session, a)).sort((a, b) =>
        istRennen(session) && !soll ? b.distanceKm - a.distanceKm : abstand(a, soll || 0) - abstand(b, soll || 0))[0]
      const einlaufen = sessions.find(s => s.typ === 'Pre-Race')?.km
      if (akt && istRennen(session) && soll && einlaufen != null && abstand(akt, einlaufen) < abstand(akt, soll)) akt = undefined
      if (!akt) continue
      zugeordnet.set(session, akt)
      frei.splice(frei.indexOf(akt), 1)
    }
    const eintraege: Omit<Eintrag, 'key'>[] = sessions.map(session => {
      const akt = zugeordnet.get(session) ?? null
      const status: Status = akt ? 'erledigt' : iso === heute ? 'heute' : iso > heute ? 'geplant' : !ab || iso < ab ? 'offen' : istOptional(session) ? 'optional' : 'ausgefallen'
      return { tag, datum, session, akt, status }
    })
    for (const akt of frei) eintraege.push({ tag, datum, session: null, akt, status: 'zusaetzlich' })
    return { tag, datum, heute: iso === heute, eintraege: eintraege.map((e, n) => ({ ...e, key: `${tag}-${n}` })) }
  })
}

/** Vergangene Wochen sind nur zum Lesen. */
export const istVergangen = (montag: string, jetzt = new Date()) => montag < localISODate(mondayOf(jetzt))

export type Verschieberegel =
  | { sperre: string }
  | { sperre: null; ziele: Record<string, string>; hinweis: string | null }  // ziele: gesperrter Tag -> Grund

const ZWEI = 'Zwei Einheiten an diesem Tag'

const geplantAm = (t: PlanTag) => t.eintraege.filter(x => x.session)
/** Einheiten verschiedener Ursprungstage: der Tausch kennt nur Wochentage und könnte sie nicht trennen.
 *  Echte Doppeltage (Lauf + Rolle, gleicher Ursprungstag) wandern dagegen gemeinsam (T-328). */
const kollidiert = (t: PlanTag) => new Set(geplantAm(t).map(x => x.session!.original_tag)).size > 1

/** Zurücksetzen nur, solange es keine erledigte Einheit auf einen anderen Tag schiebt. */
export const darfZuruecksetzen = (tage: PlanTag[]) =>
  !tage.some(t => geplantAm(t).some(x => x.akt && x.session!.original_tag && x.session!.original_tag !== t.tag))

/** Was beim Verschieben von `e` erlaubt ist; null = nichts zu verschieben (vergangene Woche, keine Einheit). */
export function verschiebeRegel(woche: Woche, tage: PlanTag[], e: Eintrag, jetzt = new Date()): Verschieberegel | null {
  if (!e.session?.original_tag || istVergangen(woche.montag, jetzt)) return null
  const quelle = tage[WOCHENTAGE.indexOf(e.tag)]
  if (kollidiert(quelle)) return { sperre: `${ZWEI}: Verschieben ist gesperrt.` }
  if (geplantAm(quelle).some(x => x.akt)) return { sperre: 'Erledigte Einheiten lassen sich nicht verschieben.' }
  if (geplantAm(quelle).some(x => istFest(x.session!))) return { sperre: 'Rennen und Einlaufen sind an den Renntag gebunden.' }

  const heute = localISODate(jetzt)
  const ziele: Record<string, string> = {}
  for (const t of tage) {
    if (t === quelle) continue
    const dort = geplantAm(t)
    const grund = localISODate(t.datum) < heute ? 'vorbei'
      : kollidiert(t) ? 'zwei Einheiten'
      : dort.some(x => x.akt) ? 'erledigt'
      : dort.some(x => istFest(x.session!)) ? 'Renntag' : null
    if (grund) ziele[t.tag] = grund
  }
  const verdraengt = tage.filter(t => t !== quelle && !ziele[t.tag]).flatMap(geplantAm)
  const nurOptional = verdraengt.length > 0 && verdraengt.every(x => istOptional(x.session!))
  const hinweis = localISODate(quelle.datum) < heute && !nurOptional
    ? `Liegt am Zieltag schon eine Einheit, rückt sie auf ${quelle.datum.toLocaleDateString('de-DE', { weekday: 'long' })} und gilt als ausgefallen.`
    : null
  return { sperre: null, ziele, hinweis }
}

const VORTAG_MAX_KM: Record<number, number> = { 1: 8, 2: 12 }

/** Zu lange oder harte Einheiten an den zwei Tagen vor einem Testlauf, z. B. nach eigenem Tausch (T-355).
 *  Nur Hinweise, deren Testlauf oder Einheit in `montag` liegt; vergangene Tage entfallen.
 *  Zwilling: coach_export.pretest_conflicts. */
export function testVortagHinweise(wochen: Pick<SyncedPlanWeek, 'week_start' | 'sessions'>[], montag: string, jetzt = new Date()): string[] {
  const tage = new Map<string, SyncedPlanSession[]>()
  for (const w of wochen) for (const s of w.sessions) {
    const i = WOCHENTAGE.indexOf(s.tag)
    if (i < 0) continue
    const iso = localISODate(tagNach(w.week_start, i))
    tage.set(iso, [...(tage.get(iso) ?? []), s])
  }
  const heute = localISODate(jetzt)
  const name = (iso: string) => {
    const d = tagNach(iso, 0)
    return `${WOCHENTAGE[(d.getDay() + 6) % 7]} ${iso.slice(8)}.${iso.slice(5, 7)}.`
  }
  const wocheVon = (iso: string) => localISODate(mondayOf(tagNach(iso, 0)))
  const hinweise: string[] = []
  for (const test of [...tage.keys()].filter(t => tage.get(t)!.some(s => s.typ === 'Test 🎯')).sort()) {
    for (const zurueck of [2, 1]) {
      const tag = localISODate(tagNach(test, -zurueck))
      if (tag < heute || (wocheVon(tag) !== montag && wocheVon(test) !== montag)) continue
      const dort = tage.get(tag) ?? []
      const km = Math.round(dort.reduce((summe, s) => summe + (s.km ?? 0), 0) * 10) / 10
      if (dort.some(s => s.typ.startsWith('Qualität') || s.rolle?.art === 'sweetspot')) {
        hinweise.push(`Testlauf ${name(test)}: ${name(tag)} ist eine harte Einheit.`)
      } else if (km > VORTAG_MAX_KM[zurueck]) {
        hinweise.push(`Testlauf ${name(test)}: ${name(tag)} ist mit ${String(km).replace('.', ',')} km zu lang (höchstens ${VORTAG_MAX_KM[zurueck]} km locker).`)
      }
    }
  }
  return hinweise
}

export const phaseName = (phase: string) => phase.split('(')[0].trim()
export const phaseText = (phase: string) => phase.replace(/\s*\(([^)]*)\)/g, ' · $1')

export function phasenGruppen(wochen: Woche[]): { name: string; wochen: Woche[] }[] {
  const gruppen: { name: string; wochen: Woche[] }[] = []
  for (const w of wochen) {
    const name = w.plan ? phaseName(wochenPhase(w.plan)) : 'Ohne gespeicherten Plan'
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
