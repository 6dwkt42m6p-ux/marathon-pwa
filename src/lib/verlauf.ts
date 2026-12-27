// Inhalt: Zeitreihen für die Diagramme im Bereich Form (Belastungsverlauf, lückenlose Wochenreihe).
// Einstieg: ctlVerlauf, verlaufAbgleich, wochenReihe.
// Regeln: Belastung = dieselbe Tagesreihe und EWMA wie computeAtlCtl (strava/load.ts), nur an Stützstellen gelesen.

import { dailyLoadSeries, localISODate, mondayOf, type StravaActivity, type SyncedThreshold } from './strava'
import { pyRound } from './pyRound'

/** CTL im 7-Tage-Abstand, letzter Punkt = heute. */
export function ctlVerlauf(acts: StravaActivity[], ftp?: number, threshold?: SyncedThreshold, wochen = 26) {
  const reihe = acts.length ? dailyLoadSeries(acts, ftp, threshold) : []
  let ctl = 0
  const taeglich = reihe.map(load => (ctl = ctl * (1 - 1 / 42) + load / 42))
  const out: { datum: Date; ctl: number }[] = []
  for (let zurueck = 0; zurueck < taeglich.length && out.length < wochen; zurueck += 7) {
    const datum = new Date()
    datum.setHours(0, 0, 0, 0)
    datum.setDate(datum.getDate() - zurueck)
    out.unshift({ datum, ctl: pyRound(taeglich[taeglich.length - 1 - zurueck], 1) })
  }
  return out
}

/** Ab dieser relativen Abweichung des letzten Gerätewerts vom Planwert entfällt die Kurve. */
export const VERLAUF_ABWEICHUNG = 0.15

/** Verlauf neben einem Planwert: ein Plan von heute setzt den letzten Punkt, sonst bleibt er der Gerätewert (`geraet`). */
export function verlaufAbgleich(verlauf: { datum: Date; ctl: number }[], planCtl: number, planStand: string | undefined, jetzt = new Date()) {
  const letzter = verlauf.at(-1)
  if (!letzter) return { punkte: verlauf, geraet: false, abweichend: false }
  if (Math.abs(letzter.ctl - planCtl) > VERLAUF_ABWEICHUNG * Math.abs(planCtl)) return { punkte: [], geraet: false, abweichend: true }
  const stand = new Date(planStand ?? '')
  const vonHeute = !Number.isNaN(stand.getTime()) && localISODate(stand) === localISODate(jetzt)
  return {
    punkte: vonHeute ? [...verlauf.slice(0, -1), { datum: letzter.datum, ctl: planCtl }] : verlauf,
    geraet: !vonHeute, abweichend: false,
  }
}

/** Die letzten `n` Wochen bis heute; Wochen ohne Eintrag kommen aus `leer`. */
export function wochenReihe<T extends { weekStart: Date }>(werte: T[], n: number, leer: (weekStart: Date) => T): T[] {
  const nachTag = new Map(werte.map(w => [localISODate(w.weekStart), w]))
  return Array.from({ length: n }, (_, i) => {
    const montag = mondayOf(new Date())
    montag.setDate(montag.getDate() - (n - 1 - i) * 7)
    return nachTag.get(localISODate(montag)) ?? leer(montag)
  })
}
