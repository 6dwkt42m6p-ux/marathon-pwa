// Inhalt: Auswertung einer Einheit für die neue Ansicht (T-348) — Verlauf in Abschnitten, Zeit je Pulszone, Ergebnis in Klartext.
// Einstieg: abschnitte, zonenZeit, ergebnis, belege, runden, bloecke, einfach.
// Regeln: reine Anzeige-Ableitungen; Erkennung und Plan-Abgleich kommen aus lib/strava, Bewertungen aus lib/vdot.

import { klartext } from './einheitText'
import { formatPace, hrrZoneCode, hrZoneCodeLthr, type WorkoutLapAnalysis } from './vdot'
import { labelText, type Korrektur, type OhneBlock } from './strava/labels'
import { planMatchResultText, type ErgebnisStatus, type PlanMatchResult } from './strava/planMatch'
import type { ActivityStreams, WorkoutClassification } from './strava'

const STEHT_MS = 0.5      // langsamer = Stehpause
const LUECKE_S = 30       // längerer Abstand zweier Messwerte = Aufzeichnungspause

export interface Abschnitt { km: number; paceSec: number | null; hr: number | null }

/** Lauf in n gleich lange Teilstrecken; Stehpausen und Aufzeichnungslücken zählen nicht zum Tempo. */
export function abschnitte(s: ActivityStreams, n: number): Abschnitt[] {
  const t = s.time ?? []
  const anzahl = Math.min(t.length, s.velocity_smooth?.length ?? 0)
  if (anzahl < 2) return []
  const mitStrecke = s.distance?.length === t.length
  const wege = [0]
  for (let i = 1; i < anzahl; i++) {
    const dt = t[i] - t[i - 1]
    const d = mitStrecke ? (s.distance![i] ?? 0) - (s.distance![i - 1] ?? 0) : (s.velocity_smooth[i] || 0) * dt
    wege.push(wege[i - 1] + Math.max(0, d || 0))
  }
  const gesamt = wege[anzahl - 1]
  if (!(gesamt > 0)) return []
  const teile = Array.from({ length: n }, () => ({ sek: 0, m: 0, hrSek: 0, hr: 0 }))
  for (let i = 1; i < anzahl; i++) {
    const dt = t[i] - t[i - 1], d = wege[i] - wege[i - 1]
    if (dt <= 0 || dt > LUECKE_S) continue
    const teil = teile[Math.min(n - 1, Math.floor((wege[i] + wege[i - 1]) / 2 / gesamt * n))]
    if (d / dt >= STEHT_MS) { teil.sek += dt; teil.m += d }
    const hr = s.heartrate?.[i]
    if (hr && hr > 0) { teil.hrSek += dt; teil.hr += hr * dt }
  }
  return teile.map((x, i) => ({
    km: gesamt * (i + 1) / n / 1000,
    paceSec: x.m > 0 ? x.sek / x.m * 1000 : null,
    hr: x.hrSek > 0 ? x.hr / x.hrSek : null,
  }))
}

/** Sekunden in Pulszone 1–5 (Schwellenpuls, sonst Pulsreserve); null ohne Pulswerte. */
export function zonenZeit(s: ActivityStreams, puls: { lthr: number | null; maxHr: number; restHr: number }): number[] | null {
  const out = [0, 0, 0, 0, 0]
  for (let i = 1; i < s.time.length; i++) {
    const hr = s.heartrate?.[i], dt = s.time[i] - s.time[i - 1]
    if (!hr || hr <= 0 || dt <= 0 || dt > LUECKE_S) continue
    const code = hrZoneCodeLthr(hr, puls.lthr) ?? (puls.maxHr > puls.restHr ? hrrZoneCode((hr - puls.restHr) / (puls.maxHr - puls.restHr) * 100) : null)
    if (code) out[Number(code[1]) - 1] += dt
  }
  return out.some(x => x > 0) ? out : null
}

const ERSETZUNGEN: [RegExp, string][] = [
  [/✓/g, ''],
  [/\bSehr lockeres Easy-Tempo\b/g, 'Sehr lockeres Tempo'],
  [/\bEasy-Pace\b/g, 'Lockeres Tempo'],
  [/\bder Easy-Mitte\b/g, 'der Mitte des lockeren Bereichs'],
  [/\bEasy-Bereich\b/g, 'lockeren Bereich'],
  [/^Easy \(E\)$/, 'Locker'],
  [/\bMarathon-Pace\b/g, 'Marathontempo'],
  [/\bM-Pace\b/g, 'Marathontempo'],
  [/\bDurchschnittspace Easy\b/g, 'Durchschnittstempo locker'],
  [/\bEasy halten\b/g, 'Locker halten'],
  [/\s\((E|M|T|Z1|kein HF)\)$/, ''],
  [/\bHF (\d+)% LTHR\b/g, 'Puls $1 % des Schwellenpulses'],
  [/\bHF (\d+)% HFR\b/g, 'Puls $1 % der Pulsreserve'],
  [/\bHF-Spitzen\b/g, 'Pulsspitzen'],
  [/\bHF-Sensor\b/g, 'Pulssensor'],
  [/\bPace-Sensor\b/g, 'Temposensor'],
  [/\bHF-Anlauf-Artefakt \(Watch\)/g, 'Puls am Anfang unzuverlässig'],
  [/\bKeine HF-Daten\b/g, 'Keine Pulsdaten'],
  [/\bPace-Daten\b/g, 'Tempodaten'],
  [/\bals Pace andeutet\b/g, 'als das Tempo andeutet'],
  [/\bPace-Verlauf\b/g, 'Verlauf'],
  [/\bPace\b/g, 'Tempo'],
  [/\bTSB\b/g, 'Frische'],
  [/\bbpm\b/g, 'Schläge pro Minute'],
  [/(\d)%/g, '$1 %'],
  [/\s[—–]\s/g, ', '],
]

/** Bewertungstexte der bisherigen Ansicht ohne Symbole und Abkürzungen. */
export function einfach(text: string): string {
  return klartext(ERSETZUNGEN.reduce((t, [alt, neu]) => t.replace(alt, neu), text))
}

export type ErgebnisArt = ErgebnisStatus | 'korrigiert' | 'test' | 'offen' | 'frei'
export interface Ergebnis { art: ErgebnisArt; titel: string; satz: string }

/** Was bei der Einheit herauskam, in einer Überschrift und einem Satz. */
export function ergebnis({ match, korrektur, classification, testText, geladen, mitVorgabe, verdict, note }: {
  match: PlanMatchResult | null
  korrektur: Korrektur | null
  classification: WorkoutClassification | null
  testText: string | null
  geladen: boolean
  /** Die geplante Einheit hat Belastungen, die sich prüfen lassen. */
  mitVorgabe: boolean
  verdict: string
  note: string
}): Ergebnis {
  if (testText) return { art: 'test', titel: 'Testlauf', satz: testText }
  const text = planMatchResultText(match)
  if (match && text) {
    const [titel, satz] = text.split(/:\s(.*)/s)
    return { art: match.korrektur ? 'korrigiert' : match.ergebnisStatus!, titel, satz }
  }
  if (korrektur) return { art: 'korrigiert', titel: 'Von dir korrigiert', satz: `${labelText(korrektur)}.` }
  if (mitVorgabe && !geladen) {
    return { art: 'offen', titel: 'Noch nicht ausgewertet', satz: 'Mit dem Verlauf wird geprüft, ob du die geplanten Belastungen gelaufen bist.' }
  }
  const erkannt = erkanntText(classification)
  if (erkannt) return { art: 'frei', titel: 'Erkannt', satz: `${erkannt}.` }
  return { art: 'frei', titel: einfach(verdict), satz: einfach(note) }
}

const anzahl = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`

/** Automatisch erkannte Belastungen; null bei einem gleichmäßigen Lauf. */
export function erkanntText(c: WorkoutClassification | null): string | null {
  if (!c || c.workoutType === 'easy') return null
  const min = Math.round(c.tempoBlocks.reduce((s, b) => s + b.durationSec, 0) / 60)
  const teile = [
    c.strides.length ? anzahl(c.strides.length, 'Stride', 'Strides') : '',
    c.intervalBlocks.length ? anzahl(c.intervalBlocks.length, 'Intervall', 'Intervalle') : '',
    c.tempoBlocks.length ? `${min} min zügiges Tempo` : '',
  ].filter(Boolean)
  return teile.length ? teile.join(', ') : null
}

/** Messwerte, die das Ergebnis des Plan-Abgleichs stützen. */
export function belege(match: PlanMatchResult | null): string[] {
  if (!match) return []
  const soll = match.targetPaceSec
  const paces = match.reps.map(r => r.paceSec).filter(p => Number.isFinite(p) && p > 0)
  if (!paces.length) {
    return match.fastestPaceSec && !match.korrektur   // nach einer Korrektur zählt die Suche der Automatik nicht mehr
      ? [`Schnellstes passendes Stück: ${formatPace(match.fastestPaceSec)} /km${soll ? `, Vorgabe ${formatPace(soll)} /km` : ''}.`]
      : []
  }
  const schnitt = paces.reduce((a, b) => a + b, 0) / paces.length
  const diff = soll ? Math.round(schnitt - soll) : 0
  const gegen = !soll ? '' : diff === 0 ? ', genau wie vorgegeben'
    : `, ${Math.abs(diff)} s ${diff > 0 ? 'langsamer' : 'schneller'} als die Vorgabe von ${formatPace(soll)} /km`
  const spanne = Math.round(Math.max(...paces) - Math.min(...paces))
  return [
    `Im Schnitt ${formatPace(schnitt)} /km${gegen}.`,
    ...(paces.length > 1 ? [`Zwischen der schnellsten und der langsamsten Belastung liegen ${spanne} s.`] : []),
  ]
}

export type Rolle = 'Einlaufen' | 'Belastung' | 'Pause' | 'Auslaufen' | 'Runde'
export interface Rundenbild {
  zeilen: { rolle: Rolle; abstand: number | null; wertung: string | null }[]
  /** Anzahl und Zieltempo, wenn die Belastungen nur aus den Runden stammen. */
  ziel: string | null
  notizen: string[]
}

const wertung = (abstand: number) => abstand < -8 ? 'zu schnell' : abstand <= 6 ? 'Zieltempo erreicht'
  : abstand <= 15 ? 'knapp zu langsam' : 'zu langsam'   // Grenzen wie analyzeWorkoutLaps

/** Passen die nach Tempo erkannten Belastungen der Runden zu dem, was das Ergebnis oben sagt? */
function rundenPassen(n: number, match: PlanMatchResult | null, k: Korrektur | null, c: WorkoutClassification | null, test: boolean): boolean {
  if (!n || test) return n > 0
  if (k && (k.art !== 'intervalle' || (k.anzahl && k.anzahl !== n))) return false
  if (match?.foundReps) return match.foundReps === n
  if (k) return true
  return match?.ergebnisStatus !== 'nicht_gelaufen' && (!erkanntText(c) || c!.intervalBlocks.length === n)
}

/**
 * Runden der Uhr passend zum Ergebnis. Belastung ist, was zur Hälfte in einer gefundenen Belastung des Plans liegt; ohne
 * solche gilt die Einteilung nach Tempo (analyzeWorkoutLaps) mit Ziel und Bewertung. Widerspricht sie dem Ergebnis
 * oben, heißt jede Zeile „Runde“. Ein Testlauf hat kein Zieltempo (D-040).
 */
export function runden({ r, match, korrektur, classification, test }: {
  r: WorkoutLapAnalysis; match: PlanMatchResult | null; korrektur: Korrektur | null; classification: WorkoutClassification | null; test: boolean
}): Rundenbild {
  const { laps } = r
  const passt = !korrektur || match?.ergebnisStatus === 'gefunden' || match?.ergebnisStatus === 'teilweise'
  const segmente = passt ? (match?.segments ?? []).filter(s => s.found) : []
  let bis = 0
  let arbeit = laps.map(l => {
    const von = bis
    bis += l.distKm
    const drin = segmente.reduce((x, s) => x + Math.max(0, Math.min(bis, s.endKm) - Math.max(von, s.startKm)), 0)
    return l.distKm > 0 && drin >= l.distKm / 2
  })
  const ausPlan = arbeit.includes(true)
  if (!ausPlan) {
    if (!rundenPassen(r.nIntervals, match, korrektur, classification, test)) {
      return { zeilen: laps.map(() => ({ rolle: 'Runde', abstand: null, wertung: null })), ziel: null, notizen: [] }
    }
    arbeit = laps.map(l => l.role === 'interval')
  }
  const erste = arbeit.indexOf(true), letzte = arbeit.lastIndexOf(true)
  const kuerzeste = Math.min(...laps.filter((_, i) => arbeit[i]).map(l => l.distKm))
  const rollen = laps.map((l, i): Rolle => arbeit[i] ? 'Belastung' : i < erste ? 'Einlaufen' : i < letzte ? 'Pause'
    : i === letzte + 1 && i < laps.length - 1 && l.distKm < kuerzeste ? 'Pause' : 'Auslaufen')   // Pause nach der letzten
  const vorgabe = match && match.targetPaceSec > 0 ? match.targetPaceSec : null
  let k = 0
  const zeilen = laps.map((l, i) => {
    const nachTempo = l.role === 'interval' ? r.intervals[k++].dev : null
    const abstand = !arbeit[i] || test ? null : vorgabe ? Math.round(l.paceSec - vorgabe) + 0 : nachTempo === null ? null : Math.round(nachTempo) + 0   // + 0: kein „−0“
    return { rolle: rollen[i], abstand, wertung: abstand === null || ausPlan ? null : wertung(abstand) }
  })
  const km = (rolle: Rolle) => laps.reduce((x, l, i) => rollen[i] === rolle ? x + l.distKm : x, 0)
  const strecke = (rolle: Rolle, min: number) => {
    const x = km(rolle), wert = `${x.toLocaleString('de-DE', { maximumFractionDigits: 1 })} km`
    return x >= min ? `${rolle}: ${wert}` : `${rolle} kurz (${wert}, mindestens ${min.toLocaleString('de-DE')} km)`
  }
  const pausen = laps.filter((_, i) => rollen[i] === 'Pause')
  return {
    zeilen,
    ziel: ausPlan || test ? null
      : `${anzahl(r.nIntervals, 'Belastung', 'Belastungen')}, ${vorgabe ? `Vorgabe ${formatPace(vorgabe)} /km` : `Ziel ${r.iPaceTarget} /km (Intervalltempo)`}.`,
    notizen: [strecke('Einlaufen', 1.5), strecke('Auslaufen', 1), ...(!pausen.length ? []
      : [pausen.every(l => l.paceSec >= r.minRestPaceSec) ? 'Pausen locker genug' : 'Pausen zu schnell, mehr Erholung einplanen'])],
  }
}

/** Zählende und schon entfernte Blöcke in ganzen Sekunden, zeitlich sortiert (Auswahl zum Entfernen). */
export function bloecke(match: PlanMatchResult | null, c: WorkoutClassification | null, ohne: OhneBlock[] | undefined): OhneBlock[] {
  const gefunden = (match?.segments ?? []).filter(s => s.found).map(s => ({ start: s.startSec, dauer: s.endSec - s.startSec }))
  const da = gefunden.length || !c ? gefunden
    : [...c.strides, ...c.intervalBlocks, ...c.tempoBlocks].map(b => ({ start: b.startSec, dauer: b.durationSec }))
  return [...(ohne ?? []), ...da.map(b => ({ start: Math.round(b.start), dauer: Math.max(1, Math.round(b.dauer)) }))]
    .filter((b, i, alle) => alle.findIndex(x => x.start === b.start && x.dauer === b.dauer) === i)
    .sort((a, b) => a.start - b.start || a.dauer - b.dauer)
}
