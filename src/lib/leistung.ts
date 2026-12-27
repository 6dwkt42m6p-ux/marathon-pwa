// Inhalt: Datenvertrag plan.performance / plan.load (T-345 rechnet in Python) und Anzeigewerte für den Bereich Form.
// Einstieg: parsePerformance, parseLoad, tempoZeilen, pulsZeilen, rennLage, rennenVorbei, marathonHeute, renntagsPrognose.
// Regeln: keine eigene Richtung oder Spanne; ohne Feld gelten nur die vorhandenen Rechnungen aus ./vdot.

import { daysUntil } from './plan'
import { buildPaceTable, feasibilityCheck, hrZones, lthrZones, racePredictor, vdotFromRace } from './vdot'

export type Trend = 'gehalten' | 'gestiegen' | 'gesunken' | 'unklar'
export type Spanne = [schnell: number, langsam: number]

export interface Beleg { date: string; kind: string; pace_sec: number; hr: number | null }

export interface Performance {
  anchor: { date: string | null; source: string | null; vdot: number | null; reliable: boolean | null } | null
  threshold_sec: number
  threshold_range_sec: Spanne | null
  marathon_sec: number | null
  marathon_range_sec: Spanne | null
  /** Renntag, für den marathon_sec gilt; null = Prognose für heute. */
  marathon_date: string | null
  marathon_name: string | null
  trend: Trend | null
  test_recommended: boolean
  next_test: string | null
  evidence: Beleg[]
}

export interface Load { ctl: number; atl: number; tsb: number; ctl_run: number | null; ctl_other: number | null }

const TRENDS: readonly string[] = ['gehalten', 'gestiegen', 'gesunken', 'unklar']
const objekt = (x: unknown): Record<string, unknown> | null =>
  x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : null
const zahl = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? x : null
const positiv = (x: unknown) => { const n = zahl(x); return n !== null && n > 0 ? n : null }
const text = (x: unknown) => typeof x === 'string' && x ? x : null
export const istDatum = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)

function spanne(x: unknown): Spanne | null {
  if (!Array.isArray(x) || x.length !== 2) return null
  const a = positiv(x[0]), b = positiv(x[1])
  return a !== null && b !== null && a <= b ? [a, b] : null
}

export function parsePerformance(x: unknown): Performance | null {
  const p = objekt(x)
  const schwelle = positiv(p?.threshold_sec)
  if (!p || schwelle === null) return null
  const a = objekt(p.anchor)
  const marathon = positiv(p.marathon_sec)
  const renntag = marathon !== null && istDatum(p.marathon_date) ? p.marathon_date : null
  return {
    anchor: a && { date: istDatum(a.date) ? a.date : null, source: text(a.source), vdot: positiv(a.vdot), reliable: typeof a.reliable === 'boolean' ? a.reliable : null },
    threshold_sec: schwelle,
    threshold_range_sec: spanne(p.threshold_range_sec),
    marathon_sec: marathon,
    marathon_range_sec: marathon === null ? null : spanne(p.marathon_range_sec),
    marathon_date: renntag,
    marathon_name: renntag === null ? null : text(p.marathon_name),
    trend: TRENDS.includes(p.trend as string) ? p.trend as Trend : null,
    test_recommended: p.test_recommended === true,
    next_test: text(p.next_test),
    evidence: (Array.isArray(p.evidence) ? p.evidence : []).flatMap(e => {
      const b = objekt(e)
      const tempo = positiv(b?.pace_sec)
      return b && istDatum(b.date) && tempo !== null
        ? [{ date: b.date, kind: text(b.kind) ?? '', pace_sec: tempo, hr: positiv(b.hr) }] : []
    }),
  }
}

export function parseLoad(x: unknown): Load | null {
  const l = objekt(x)
  const ctl = zahl(l?.ctl), atl = zahl(l?.atl), tsb = zahl(l?.tsb)
  if (!l || ctl === null || atl === null || tsb === null) return null
  return { ctl, atl, tsb, ctl_run: zahl(l.ctl_run), ctl_other: zahl(l.ctl_other) }
}

export function tempoZeilen(vdot: number) {
  const p = buildPaceTable(vdot)
  return [
    { name: 'Locker', zweck: 'Dauerläufe, langer Lauf', wert: `${p.E_high} – ${p.E_low}`, zone: 2 },
    { name: 'Marathon', zweck: 'Endtempo, Renntempo', wert: p.M, zone: 3 },
    { name: 'Schwelle', zweck: 'Blöcke von 10 bis 20 min', wert: p.T, zone: 4 },
    { name: 'Intervall', zweck: '1000er, 400er', wert: p.I, zone: 5 },
    { name: 'Strides', zweck: 'Kurze Steigerungen', wert: p.R, zone: 5 },
  ]
}

/** Zeiten je Intervall-Länge (m:ss für die Strecke, keine Pace). */
export function intervallZeiten(vdot: number) {
  const p = buildPaceTable(vdot)
  return [[400, p.I_400m], [600, p.I_600m], [800, p.I_800m], [1000, p.I_1000m], [1200, p.I_1200m]] as [number, string][]
}

export interface PulsZeile { name: string; bereich: string; zusatz: string }

/** Friel-Zonen aus der Schwelle; ohne Schwelle (`lthr` null) Karvonen. */
export function pulsZeilen(lthr: number | null | undefined, maxHr: number, restHr: number): PulsZeile[] {
  const name = (z: string) => z.replace(/^Z\d — /, '')
  if (lthr && lthr > 0) {
    return lthrZones(lthr).map((z, i) => ({
      name: name(z.zone), zusatz: `${z.pct} der Schwelle`,
      bereich: z.bpmHi == null ? `ab ${z.bpmLo}` : i === 0 ? `bis ${z.bpmHi}` : `${z.bpmLo} – ${z.bpmHi}`,
    }))
  }
  // hrZones().pctMax enthält Schläge statt Prozent, deshalb hier aus dem Bereich gerechnet.
  return hrZones(maxHr, restHr).map(z => {
    const [von, bis] = (z.hfRange.match(/\d+/g) ?? []).map(n => Math.round(Number(n) / maxHr * 100))
    return { name: name(z.zone), bereich: z.hfRange.replace(' bpm', '').replace('–', ' – '), zusatz: `${von}–${bis} % vom Maximalpuls` }
  })
}

/** Marathonzeit zum heutigen VDOT, ohne Projektion auf den Renntag. */
export const marathonHeute = (vdot: number) => racePredictor(vdot, 42195).predictedSec

/** Vorbei erst ab dem Tag nach dem Rennen. */
export const rennenVorbei = (datum: string, jetzt = new Date()) => daysUntil(new Date(`${datum}T00:00:00`), jetzt) < 0

export interface RenntagsPrognose { datum: string; name: string | null; sec: number; spanne: Spanne | null }

/** Marathonprognose des Plans für einen Renntag, der noch nicht vorbei ist. */
export function renntagsPrognose(p: Performance | null, jetzt = new Date()): RenntagsPrognose | null {
  if (!p?.marathon_date || p.marathon_sec === null || rennenVorbei(p.marathon_date, jetzt)) return null
  return { datum: p.marathon_date, name: p.marathon_name, sec: p.marathon_sec, spanne: p.marathon_range_sec }
}

export interface RennEingabe {
  vdot: number
  datum: string
  distM: number
  zielSec: number
  tsb: number | null
  ctlRising: boolean | null
  paceFade: number | null
  lowData: boolean
}

export function rennLage(e: RennEingabe, jetzt = new Date()) {
  const tag = new Date(e.datum)
  const wochen = Math.max(0, Math.floor((tag.getTime() - jetzt.getTime()) / (7 * 24 * 3600 * 1000)))
  const zielVdot = vdotFromRace(e.distM, e.zielSec)
  return {
    tag, wochen, zielVdot,
    machbar: feasibilityCheck(e.vdot, zielVdot, wochen),
    heuteSec: racePredictor(e.vdot, e.distM).predictedSec,
    pred: racePredictor(e.vdot, e.distM, {
      weeksToRace: wochen, tsb: e.tsb, ctlRising: e.ctlRising, paceFadeRecent: e.paceFade, lowData: e.lowData,
    }),
  }
}

