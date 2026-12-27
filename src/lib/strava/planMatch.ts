// Inhalt: Plan-gefuehrte Segmentsuche — sucht die geplante Struktur (struktur_daten) direkt im Stream.
// Zweck: Zwilling von streams_plan_match.py (Python = Referenz, T-304/T-305): intervals/tempo (n schnellste
//   nicht ueberlappende Fenster der Rep-Laenge), longrun_ff (ein Fenster ab ~wu_km), test (T-191-Testsegment),
//   strides (isolierte Fenster nach wu_km). Ausser strides/test nur Treffer mit Kontrast (T-344),
//   ausgenommen die ohne Pause durchgelaufene Serie (continuousSeries). Fassade matchBlocksToPlan: Plan-Pfad, sonst generisch.
// Einstieg: findPlannedSegments, matchBlocksToPlan, testSegmentSpan, planMatchStatusText,
//   planMatchHeaderSuffix, planMatchResultText, PLAN_KIND_HEADER_LABELS, PLAN_MATCH_VERSION.
// Abschnitte: Konstanten · Easy-Anker · Stream-Vorbereitung · Fenster/Greedy · Testsegment · Ergebnis
//   · Ergebnis-Status (T-344) · Fassade · Anzeige-Texte (T-306-Desktop-Texte).
// Paritaet (T-171/T-283): Stream-Fixtures tests/fixtures/parity (match_blocks_to_plan), Rundung wie Python
//   round() ueber ../pyRound. Konstanten nur Verhaeltnisse (T-011); Bewertung nur ueber executionQuality.
// Regeln: importiert ../analytics, ../vdot, ../pyRound, ./classify, ./strides. NICHT im Index ./strava re-exportiert
//   (analytics importiert den Index -> Laufzeitzyklus, Gate importGraph.test.ts); Importe direkt hierher.
import {
  executionQuality, matchBlocksGeneric, dataQualityScore, DQ_PACE_MIN_SCORE, EXEC_TOL_BY_ZONE, EXEC_TOL_FALLBACK_BY_ZONE,
  type ExecutionQualityResult, type MatchBlocksToPlanResult, type MatchedRep,
} from '../analytics'
import { trainingPaces, formatPace, ZONES, vo2AtVelocity, type ZoneKey } from '../vdot'
import { pyRound, pyRoundHalfEven } from '../pyRound'
import {
  classifyWorkoutStructure, validSpeeds, bisectLeft, slowRunS, MP_FASTER_THAN_REST, type IntervalBlock, type WorkoutClassification,
} from './classify'
import { findStrides, STRIDE_SERIES_MIN } from './strides'
import {
  LABEL_MAX_COUNT, LABEL_NAMES, isRemoved, korrekturVon, labelText, type Korrektur, type LabelArt, type OhneBlock, type RunLabel,
} from './labels'
import type { ActivityStreams } from './types'
import type { WorkoutStrukturDaten } from '../plan'

// ── Konstanten (nur Verhaeltnisse, T-011) ────────────────────────────────────
export const PLAN_FOUND_TOL_FACTOR = 2.0
export const PLAN_STOP_FRAC_OF_EASY = 0.5
export const PLAN_REST_FRAC = 0.5
export const PLAN_TRUNC_MIN_FRAC = 0.9
export const PLAN_FF_WU_SLACK_FRAC = 0.2
export const PLAN_TEST_MIN_LEN_FRAC = 0.8
export const PLAN_MATCHED_MIN_FRAC = 0.5
export const PLAN_SPIKE_FACTOR = 1.5
export const PLAN_SPIKE_REF_PCTL = 0.95
export const PLAN_STRIDES_WU_MIN_FRAC = 0.5
export const PLAN_MATCH_VERSION = 4   // T-353: Serie mit flotter Trabpause
export const PLAN_OTHER_DUR_RATIO = 2.0     // Belastungen < 1/2 bzw. > 2 x Rep-Dauer = andere Einheit
export const PLAN_SHORT_WINDOW_FRAC = 0.25  // Zieltempo schon ueber 1/4 Rep erreicht = Grenzfall
export const DQ_GAP_S = 30                // T-344: laengere Luecke im Zeit-Stream ...
export const DQ_GAP_MOVING_MS = 1.0       // ... mit diesem Schnitt laut Distanz = weitergelaufen (sonst Autopause)
export const DQ_GAP_MAX_SHARE = 0.10      // ab diesem Anteil der Laufzeit ist "nicht gelaufen" nicht belegbar
// Kontrast (T-344)
export const PLAN_RECOVERY_SPEED_FRAC = 0.9  // Erholung = lokales Tempo < 90 % des Fensters
export const PLAN_SMOOTH_HALF_S = 5          // halbes Fenster fuer das lokale Tempo
export const PLAN_RECOVERY_MIN_S = 4 * PLAN_SMOOTH_HALF_S  // ... so lange am Stueck (hoechstens halbe Pause)
export const PLAN_BLOCK_MAX_RATIO = 1.75     // schnelles Stueck >= 1,75 x Fenster = Teil eines Blocks
export const PLAN_REST_RUN_MIN_FRAC = 0.25   // Einzelblock: Restlauf-Vergleich erst ab Rest >= 1/4 Blockdauer
export const PLAN_CONTINUOUS_EXTRA_FRAC = 0.25  // durchgelaufene Serie: hoechstens Arbeit + Pausen + 1/4 der Arbeit (D-040)
export const PLAN_SERIES_REST_FRAC = 0.95  // Serie mit flotter Trabpause: Pause im Mittel < 95 % des Fenstertempos (T-353)
export const PLAN_SERIES_REST_MAX = 2.0  // ... und hoechstens doppelt so lang wie geplant
const SUPPORTED_KINDS = ['intervals', 'tempo', 'longrun_ff', 'test', 'strides']
const M_PER_KM = 1000
const SEC_PER_MIN = 60

// streams_classify._TEST_SEGMENT_* (T-191/T-261/T-263)
const TEST_SEGMENT_MIN_DURATION_S = 180
const TEST_SEGMENT_MIN_DISTANCE_M = 1500
const TEST_SEGMENT_MAX_GAP_S = 45
const TEST_SEGMENT_GAP_SLOW_FRAC = 0.9
const TEST_SEGMENT_BLOCK_GAP_CEIL_S = 75

/** Struktur-Vorgabe wie sie aus sync.json kommt — Felder koennen fehlen/null sein. */
type Planned = Partial<WorkoutStrukturDaten> & Record<string, unknown>

export interface PlanSegment {
  startSec:    number
  endSec:      number
  startKm:     number
  endKm:       number
  distanceM:   number
  durationSec: number
  elapsedSec:  number
  paceSec:     number
  deltaSec:    number
  avgHr:       number | null
  found:       boolean
}

export type ErgebnisStatus = 'gefunden' | 'teilweise' | 'nicht_gelaufen' | 'andere_einheit' | 'unsicher'

export interface PlanMatchResult extends MatchBlocksToPlanResult {
  ergebnisStatus?: ErgebnisStatus
  status:          'found' | 'partial' | 'missed'
  segments:        PlanSegment[]
  fastestPaceSec?: number | null
  source:          'plan' | 'generic'
  korrektur?:      Korrektur // Korrektur des Nutzers (T-348)
  rejected?:       boolean   // mangels Kontrast verworfen (T-344)
}

/** Python `_finite_pos`: endliche Zahl > 0, sonst null (auch fuer null/undefined/Strings). */
function finitePos(x: unknown): number | null {
  if (x === null || x === undefined || typeof x === 'boolean') return null
  const f = Number(x)
  return Number.isFinite(f) && f > 0 ? f : null
}

// ── Easy-Anker ───────────────────────────────────────────────────────────────

/** training_paces des VDOT; ohne VDOT aus der Soll-Pace (Daniels invertiert). Python `_anchor_paces`. */
function anchorPaces(planned: Planned, vdot: unknown): Record<ZoneKey, number> | null {
  let v = finitePos(vdot)
  if (v === null) {
    const zone = planned.zone as string | undefined
    const target = finitePos(planned.target_pace_sec)
    if (!zone || !(zone in ZONES) || target === null) return null
    v = vo2AtVelocity(M_PER_KM * SEC_PER_MIN / target) / ZONES[zone as ZoneKey]
  }
  return trainingPaces(v)
}

// ── Stream-Vorbereitung ──────────────────────────────────────────────────────

interface Prep { n: number; t: number[]; d: number[]; mt: number[]; hs: number[]; hc: number[]; v?: number[] }

/** Python `_prepare`: Zeit, kumulative Distanz (GPS-Sprung-gefiltert), Bewegungszeit, HF-Praefixsummen. */
function prepare(streams: ActivityStreams | null | undefined, easyPace: number | null, rPace: number | null): Prep | null {
  const tRaw = streams?.time
  if (!tRaw || tRaw.length < 2) return null
  const n = tRaw.length
  const t = tRaw.map(x => Number(x))
  const velRaw = streams?.velocity_smooth
  const vel = velRaw && velRaw.length === n ? velRaw.map(x => finitePos(x) ?? 0) : null
  const dist = streams?.distance as (number | null)[] | undefined
  let d: number[]
  if (dist && dist.length === n && dist.every(x => x !== null && x !== undefined && !Number.isNaN(x))) {
    d = dist.map(x => Number(x))
  } else if (vel !== null) {
    d = new Array(n).fill(0)
    for (let k = 1; k < n; k++) d[k] = d[k - 1] + vel[k - 1] * Math.max(t[k] - t[k - 1], 0)
  } else {
    return null
  }
  let vMax: number | null
  if (rPace) {
    vMax = PLAN_SPIKE_FACTOR * M_PER_KM / rPace
  } else {
    const src: number[] = vel ?? (() => {
      const out: number[] = []
      for (let k = 1; k < n; k++) if (t[k] > t[k - 1]) out.push((d[k] - d[k - 1]) / (t[k] - t[k - 1]))
      return out
    })()
    const ref = src.filter(x => x > 0).sort((a, b) => a - b)
    vMax = ref.length
      ? PLAN_SPIKE_FACTOR * ref[Math.min(ref.length - 1, Math.floor(ref.length * PLAN_SPIKE_REF_PCTL))]
      : null
  }
  if (vMax) {
    const clean = new Array(n).fill(0)
    clean[0] = d[0]
    for (let k = 1; k < n; k++) {
      const dt = Math.max(t[k] - t[k - 1], 0)
      let inc = d[k] - d[k - 1]
      if ((dt > 0 && inc / dt > vMax) || (dt === 0 && inc > 0)) {
        inc = vel !== null ? Math.min(vel[k - 1], vMax) * dt : vMax * dt
      }
      clean[k] = clean[k - 1] + inc
    }
    d = clean
  }
  const speeds: number[] = []
  for (let k = 1; k < n; k++) speeds.push(t[k] > t[k - 1] ? (d[k] - d[k - 1]) / (t[k] - t[k - 1]) : 0)
  let vStop: number
  if (easyPace) {
    vStop = PLAN_STOP_FRAC_OF_EASY * M_PER_KM / easyPace
  } else {
    const pos = speeds.filter(s => s > 0).sort((a, b) => a - b)
    if (!pos.length) return null
    vStop = PLAN_STOP_FRAC_OF_EASY * pos[Math.floor(pos.length / 2)]
  }
  const mt = new Array(n).fill(0)
  for (let k = 1; k < n; k++) {
    const dt = t[k] - t[k - 1]
    mt[k] = mt[k - 1] + (dt > 0 && speeds[k - 1] >= vStop ? dt : 0)
  }
  const hr = streams?.heartrate
  const hs = new Array(n).fill(0), hc = new Array(n).fill(0)
  if (hr && hr.length === n) {
    for (let k = 1; k < n; k++) {
      const h = finitePos(hr[k])
      hs[k] = hs[k - 1] + (h ?? 0)
      hc[k] = hc[k - 1] + (h ? 1 : 0)
    }
  }
  if (d[n - 1] <= 0 || mt[n - 1] <= 0) return null
  return { n, t, d, mt, hs, hc }
}

// ── Fenster / Greedy ─────────────────────────────────────────────────────────

type Cand = [pace: number, i: number, j: number]

/** Python `_long_stops`: Startindizes zusammenhaengender Stopps > capS. */
function longStops(prep: Prep, capS: number | null): number[] {
  if (capS === null) return []
  const { t, mt, n } = prep
  const out: number[] = []
  let runStart: number | null = null, runLen = 0
  for (let k = 1; k < n; k++) {
    const moving = mt[k] > mt[k - 1]
    if (!moving && t[k] > t[k - 1]) {
      runStart = runStart === null ? k - 1 : runStart
      runLen += t[k] - t[k - 1]
      continue
    }
    if (moving) {
      if (runStart !== null && runLen > capS) out.push(runStart)
      runStart = null; runLen = 0
    }
  }
  if (runStart !== null && runLen > capS) out.push(runStart)
  return out
}

/** Python `_candidates`: alle Fenster der Laenge `length` (m bzw. s Bewegungszeit), Start in Bewegung. */
function candidates(prep: Prep, length: number, byDistance: boolean, minStartM = 0, stopCapS: number | null = null): Cand[] {
  const { d, mt, n } = prep
  const axis = byDistance ? d : mt
  const stops = longStops(prep, stopCapS)
  const out: Cand[] = []
  let j = 0, sIdx = 0
  for (let i = 0; i < n - 1; i++) {
    if (mt[i + 1] <= mt[i] || d[i] < minStartM) continue
    j = Math.max(j, i + 1)
    while (j < n && axis[j] - axis[i] < length) j++
    if (j >= n) break
    while (sIdx < stops.length && stops[sIdx] < i) sIdx++
    let end = j
    if (sIdx < stops.length && stops[sIdx] < j) {
      end = stops[sIdx]
      if (axis[end] - axis[i] < PLAN_TRUNC_MIN_FRAC * length) continue
    }
    const dist = d[end] - d[i], mov = mt[end] - mt[i]
    if (dist > 0 && mov > 0) out.push([mov / (dist / M_PER_KM), i, end])
  }
  return out
}

const pairKey = (i: number, j: number) => `${i}:${j}`

/** Python `_select`: k schnellste nicht ueberlappende Fenster (Abstand >= gapS), chronologisch. */
function select(prep: Prep, cands: Cand[], k: number, gapS: number, demote: Set<string> = new Set()): Cand[] {
  const t = prep.t
  const keyed = cands.map(c => ({ c, dem: demote.has(pairKey(c[1], c[2])) ? 1 : 0, r: pyRound(c[0], 1) }))
  keyed.sort((a, b) => (a.dem - b.dem) || (a.r - b.r) || (b.c[1] - a.c[1]))
  const chosen: Cand[] = []
  for (const { c } of keyed) {
    const [, i, j] = c
    if (chosen.some(([, ci, cj]) => t[i] < t[cj] + gapS && t[j] > t[ci] - gapS)) continue
    chosen.push(c)
    if (chosen.length >= k) break
  }
  return chosen.sort((a, b) => a[1] - b[1])
}

/** Python `_flank_fast`: Nachbarstueck gleicher Laenge kaum langsamer -> Fenster gehoert zu einem Block. */
function flankFast(prep: Prep, cand: Cand, length: number, byDistance: boolean, easy: number | null, thr: number): boolean {
  const [pace, i, j] = cand
  const { t, d, mt, n } = prep
  const axis = byDistance ? d : mt
  const limit = easy ? (pace + easy) / 2 : thr
  const fast = (a: number, b: number) => {
    const dist = d[b] - d[a]
    return dist > 0 && (t[b] - t[a]) / (dist / M_PER_KM) < limit
  }
  let lo = i
  while (lo > 0 && axis[i] - axis[lo] < length) lo--
  let hi = j
  while (hi < n - 1 && axis[hi] - axis[j] < length) hi++
  return fast(lo, i) || fast(j, hi)
}

// ── Testsegment (streams_classify._test_segment_span, ohne LTHR-Teil) ────────

export interface TestSegmentSpan { distanceM: number; durationS: number; startSec: number; endSec: number }

/** Zwilling von streams_classify._test_segment_span (Lage des T-191-Testsegments; LTHR nicht portiert). */
export function testSegmentSpan(streams: ActivityStreams | null | undefined, vdot: number | null): TestSegmentSpan | null {
  if (!streams) return null
  const time = streams.time, dist = streams.distance
  const vel = streams.velocity_smooth && validSpeeds(streams.velocity_smooth)
  let hr: number[] | undefined = streams.heartrate
  if (!time || !time.length || !vel || !vel.length || !dist || !dist.length) return null
  if (time.length !== vel.length || time.length !== dist.length) return null
  if (time.length < 10) return null
  if (hr !== undefined && hr !== null && hr.length !== time.length) hr = undefined

  let cls: WorkoutClassification
  try { cls = classifyWorkoutStructure(time, vel, hr, vdot) } catch { return null }

  const spans: [number, number, number][] = []
  for (const b of [...(cls.tempoBlocks ?? []), ...(cls.intervalBlocks ?? [])]) {
    if (b.startSec == null || b.durationSec == null) continue
    const pace = b.avgPaceSec
    const bV = pace ? 1000 / pace : 0
    spans.push([b.startSec, b.startSec + b.durationSec, bV])
  }
  if (!spans.length) return null
  spans.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]))

  const clusters: [number, number, number][] = [[...spans[0]]]
  for (const [bStart, bEnd, bV] of spans.slice(1)) {
    const last = clusters[clusters.length - 1]
    const gapBlocks = bStart - last[1]
    let merge = false
    if (gapBlocks <= TEST_SEGMENT_BLOCK_GAP_CEIL_S) {
      const pos = [last[2], bV].filter(v => v > 0)
      const refV = pos.length ? Math.min(...pos) : 0
      const pause = refV > 0
        ? slowRunS(time, vel, last[1] - 30, bStart + 30, refV * TEST_SEGMENT_GAP_SLOW_FRAC)
        : gapBlocks
      merge = pause <= TEST_SEGMENT_MAX_GAP_S
    }
    if (merge) { last[1] = Math.max(last[1], bEnd); last[2] = bV }
    else clusters.push([bStart, bEnd, bV])
  }
  let best = clusters[0]
  for (const c of clusters) if (c[1] - c[0] > best[1] - best[0]) best = c
  const [startSec, endSec] = best

  let si = bisectLeft(time, startSec), ei = bisectLeft(time, endSec)
  si = Math.min(Math.max(si, 0), time.length - 1)
  ei = Math.min(Math.max(ei, 0), time.length - 1)
  if (ei <= si) return null
  const dEi = dist[ei] as number | null, dSi = dist[si] as number | null
  if (dEi === null || dSi === null || dEi === undefined || dSi === undefined) return null
  const distanceM = dEi - dSi
  const durationS = time[ei] - time[si]
  if (Number.isNaN(durationS) || Number.isNaN(distanceM)) return null
  if (durationS < TEST_SEGMENT_MIN_DURATION_S || distanceM < TEST_SEGMENT_MIN_DISTANCE_M) return null
  return { distanceM, durationS, startSec: time[si], endSec: time[ei] }
}

// ── Ergebnis ─────────────────────────────────────────────────────────────────

// ── Kontrast (T-344) ─────────────────────────────────────────────────────────

/** Python `_local_speeds`: Tempo (m/s) je Sample ueber +-PLAN_SMOOTH_HALF_S Sekunden. */
function localSpeeds(prep: Prep): number[] {
  const { t, d, n } = prep
  const out = new Array<number>(n).fill(0)
  let lo = 0, hi = 0
  for (let k = 0; k < n; k++) {
    while (t[k] - t[lo] > PLAN_SMOOTH_HALF_S) lo++
    while (hi < n - 1 && t[hi + 1] - t[k] <= PLAN_SMOOTH_HALF_S) hi++
    const [a, b] = hi > lo ? [lo, hi] : [Math.max(k - 1, 0), Math.max(k, 1)]
    out[k] = t[b] > t[a] ? (d[b] - d[a]) / (t[b] - t[a]) : 0
  }
  return out
}

/** Python `_in_longer_block`: Fenster liegt in einem gleich schnellen, deutlich laengeren Stueck. */
function inLongerBlock(prep: Prep, i: number, j: number, restS: number | null): boolean {
  const { t, d, mt, n } = prep
  const v = prep.v as number[]
  const need = restS ? Math.min(PLAN_RECOVERY_MIN_S, PLAN_REST_FRAC * restS) : PLAN_RECOVERY_MIN_S
  const slow = PLAN_RECOVERY_SPEED_FRAC * (d[j] - d[i]) / (mt[j] - mt[i])
  const limit = PLAN_BLOCK_MAX_RATIO * (mt[j] - mt[i])
  let mid = Math.floor((i + j) / 2)
  if (v[mid] < slow) {   // Fenster quer ueber den Blockrand: im schnellen Teil ansetzen, nicht in der Erholung
    const ref = v.slice(i, j + 1).sort((a, b) => a - b)[Math.floor((j - i) * 3 / 4)]
    const center = mid
    let best = -1
    for (let k = i; k <= j; k++) if (v[k] >= ref && (best < 0 || Math.abs(k - center) < Math.abs(best - center))) best = k
    mid = best
  }
  const ends = [-1, 1].map(step => {
    let k = mid, edge = mid, low = 0
    while (k + step >= 0 && k + step < n && low < need && Math.abs(mt[edge] - mt[mid]) < limit) {
      k += step
      if (v[k] < slow) low += Math.abs(t[k] - t[k - step])
      else { low = 0; edge = k }
    }
    return edge
  })
  return mt[ends[1]] - mt[ends[0]] >= limit
}

/** Python `_stands_out`: Median-Tempo des Blocks >= 4 % ueber dem Restlauf (oder kaum Restlauf). */
function standsOut(prep: Prep, i: number, j: number): boolean {
  const { d, mt } = prep
  const v = prep.v as number[]
  const mov = mt[j] - mt[i]
  const restM = d[d.length - 1] - d[0] - (d[j] - d[i]), restS = mt[mt.length - 1] - mov
  if (restS < PLAN_REST_RUN_MIN_FRAC * mov || restM <= 0) return true
  const inside: number[] = []
  for (let k = i + 1; k <= j; k++) if (mt[k] > mt[k - 1]) inside.push(v[k])
  inside.sort((a, b) => a - b)
  return inside[Math.floor(inside.length / 2)] >= MP_FASTER_THAN_REST * restM / restS
}

/** Python `_series_with_fast_rest`: schnellste Fenster mit messbaren Pausen dazwischen, davor und danach, sonst []. */
function seriesWithFastRest(prep: Prep, cands: Cand[], reps: number, restS: number | null, thr: number): Cand[] {
  const { t, d, mt, n } = prep
  if (!restS) return []
  const picks = select(prep, cands, reps, PLAN_REST_FRAC * restS)
  if (picks.length < reps || picks.some(c => c[0] > thr)) return []
  const dist = picks.reduce((s, [, i, j]) => s + (d[j] - d[i]), 0)
  const mov = picks.reduce((s, [, i, j]) => s + (mt[j] - mt[i]), 0)
  const slow = PLAN_SERIES_REST_FRAC * dist / mov
  const rests = (a: number, b: number) => t[b] <= t[a] || (d[b] - d[a]) / (t[b] - t[a]) < slow
  for (let k = 1; k < picks.length; k++) {
    const a = picks[k - 1][2], b = picks[k][1]
    if (t[b] - t[a] > PLAN_SERIES_REST_MAX * restS || !rests(a, b)) return []
  }
  const first = picks[0][1], last = picks[picks.length - 1][2]
  const before = bisectLeft(t, t[first] - restS)
  const after = Math.min(bisectLeft(t, t[last] + restS), n - 1)
  return rests(before, first) && rests(last, after) ? picks : []
}

/** Python `_continuous_series`: Teile einer ohne Pause durchgelaufenen Serie (reps gleiche Stuecke), sonst []. */
function continuousSeries(prep: Prep, reps: number, rep: number, byDistance: boolean, restS: number | null,
  target: number, thr: number): Cand[] {
  const { t, d, mt, n } = prep
  const v = prep.v as number[]
  const axis = byDistance ? d : mt
  const work = reps * rep
  let pauses = (reps - 1) * (restS ?? 0)
  if (byDistance) pauses *= M_PER_KM / target   // Pausenzeit als Strecke im Soll-Tempo
  const need = restS ? Math.min(PLAN_RECOVERY_MIN_S, PLAN_REST_FRAC * restS) : PLAN_RECOVERY_MIN_S
  const slow = PLAN_RECOVERY_SPEED_FRAC * M_PER_KM / target
  const spans: [number, number][] = []
  let start: number | null = null, edge = 0, low = 0
  for (let k = 0; k < n; k++) {
    if (v[k] >= slow) {
      start ??= k
      edge = k
      low = 0
    } else if (start !== null) {
      low += t[k] - t[k - 1]
      if (low >= need) {
        spans.push([start, edge])
        start = null
      }
    }
  }
  if (start !== null) spans.push([start, edge])
  for (const [i, j] of spans) {
    const size = axis[j] - axis[i], dist = d[j] - d[i]
    if (size < PLAN_TRUNC_MIN_FRAC * work || size > work + pauses + PLAN_CONTINUOUS_EXTRA_FRAC * work) continue
    if (dist <= 0 || (mt[j] - mt[i]) / (dist / M_PER_KM) > thr || !standsOut(prep, i, j)) continue
    const cuts: number[] = []
    for (let q = 0; q < reps; q++) {
      const x = axis[i] + size * q / reps
      let c = i
      while (c < j && axis[c] < x) c++
      cuts.push(c)
    }
    cuts.push(j)
    return cuts.slice(1)
      .map((b, q): Cand => [0, cuts[q], b])
      .filter(([, a, b]) => d[b] > d[a] && mt[b] > mt[a])
  }
  return []
}

function segment(prep: Prep, i: number, j: number, target: number, thr: number, ok = true): PlanSegment {
  const { t, d, mt, hs, hc } = prep
  const dist = d[j] - d[i], mov = mt[j] - mt[i]
  const pace = mov / (dist / M_PER_KM)
  const nHr = hc[j] - hc[i]
  return {
    startSec: t[i], endSec: t[j],
    startKm: pyRound(d[i] / M_PER_KM, 2), endKm: pyRound(d[j] / M_PER_KM, 2),
    distanceM: pyRoundHalfEven(dist), durationSec: pyRoundHalfEven(mov), elapsedSec: pyRoundHalfEven(t[j] - t[i]),
    paceSec: pyRoundHalfEven(pace), deltaSec: pyRoundHalfEven(pace - target),
    avgHr: nHr ? pyRound((hs[j] - hs[i]) / nHr, 1) : null,
    found: ok && pace <= thr,
  }
}

/** Python `_stride_picks`: Fenster aus der Stride-Suche (hoechstens plannedN), ab minStartM. */
function stridePicks(prep: Prep, streams: ActivityStreams, plannedN: number, minStartM: number): Cand[] {
  const { t, d, mt, n } = prep
  const vel = streams.velocity_smooth
  if (!vel || vel.length !== n) return []
  const picks: Cand[] = []
  for (const c of findStrides(t, vel, plannedN)) {
    const i = bisectLeft(t, c.startS)
    const j = Math.min(bisectLeft(t, c.endS), n - 1)
    if (j > i && d[i] >= minStartM && d[j] > d[i] && mt[j] > mt[i]) picks.push([NaN, i, j])
  }
  return picks
}

function status(found: number, planned: number): PlanMatchResult['status'] {
  if (found >= planned) return 'found'
  return found > 0 ? 'partial' : 'missed'
}

function label(found: number, planned: Planned, repPaces: number[], fastest: number | null, target: number): string {
  const repM = finitePos(planned.rep_m), repSec = finitePos(planned.rep_sec)
  const unit = repM
    ? `${found}×~${pyRound(repM / M_PER_KM, 1).toFixed(1).replace('.', ',')} km`
    : `${found}×${pyRoundHalfEven((repSec as number) / SEC_PER_MIN)} min`
  let avg: number, what: string
  if (repPaces.length) {
    avg = repPaces.reduce((a, p) => a + p, 0) / repPaces.length
    what = 'Ø'
  } else if (fastest !== null) {
    avg = fastest; what = 'nicht gefunden · schnellstes Fenster'
  } else {
    return `${unit} · kein Fenster in Rep-Länge`
  }
  const delta = avg - target
  const sign = delta >= 0 ? '+' : '-'
  return `${unit} · ${what} ${formatPace(avg)} vs. ${formatPace(target)} Soll (${sign}${pyRoundHalfEven(Math.abs(delta))} s)`
}

/**
 * Zwilling von streams_plan_match.find_planned_segments (T-304/T-305): sucht die geplante Struktur
 * direkt im Stream. null bei fehlender/nicht unterstuetzter Vorgabe oder unbrauchbaren Streams; sonst
 * Format des generischen Abgleichs + status, segments (chronologisch, mit found-Flag), fastestPaceSec,
 * source 'plan'. Gefunden: Pace (Bewegungszeit) <= min(Soll + 2 x Zonen-Toleranz, E_high).
 */
export function findPlannedSegments(
  streams: ActivityStreams | null | undefined,
  planned: WorkoutStrukturDaten | null | undefined,
  vdot?: number | null,
  ohne?: OhneBlock[],
): PlanMatchResult | null {
  const p = planned as Planned | null | undefined
  if (!p || !SUPPORTED_KINDS.includes(p.kind as string)) return null
  const reps = p.reps as number
  const repM = finitePos(p.rep_m), repSec = finitePos(p.rep_sec)
  const target = finitePos(p.target_pace_sec)
  const zone = p.zone as string
  const tol = (EXEC_TOL_BY_ZONE as Record<string, number>)[zone]
    ?? (EXEC_TOL_FALLBACK_BY_ZONE as Record<string, number | undefined>)[zone]
  if (!reps || reps <= 0 || !(repM || repSec) || target === null || tol === undefined) return null
  const kind = p.kind as string
  if ((kind === 'longrun_ff' || kind === 'test') && !repM) return null
  const anchor = anchorPaces(p, vdot)
  const easy = anchor ? finitePos(anchor.E_high) : null
  const rPace = anchor ? finitePos(anchor.R) : null
  const prep = prepare(streams, easy, rPace)
  if (prep === null) return null
  let thr = target + PLAN_FOUND_TOL_FACTOR * tol
  if (easy) thr = Math.min(thr, easy)

  prep.v = localSpeeds(prep)
  const keep = (c: Cand[]) => ohne?.length
    ? c.filter(([, i, j]) => !isRemoved(prep.t[i], prep.t[j] - prep.t[i], ohne)) : c   // T-348: vom Nutzer entfernt
  let picks: Cand[] = []
  let cands: Cand[] = []
  let demote = new Set<string>()
  let minStart = 0
  if (kind === 'test') {
    const span = testSegmentSpan(streams, finitePos(vdot))
    if (span && span.distanceM >= PLAN_TEST_MIN_LEN_FRAC * (repM as number)) {
      const t = prep.t
      const nearest = (x: number) => {
        let best = 0
        for (let k = 1; k < prep.n; k++) if (Math.abs(t[k] - x) < Math.abs(t[best] - x)) best = k
        return best
      }
      const i = nearest(span.startSec), j = nearest(span.endSec)
      if (j > i && prep.mt[j] > prep.mt[i] && prep.d[j] > prep.d[i]) picks = keep([[NaN, i, j]])
    }
    if (!picks.length) picks = select(prep, keep(candidates(prep, repM as number, true)), 1, 0)
  } else if (kind === 'longrun_ff') {
    const wuKm = finitePos(p.wu_km) ?? 0
    const minStart = wuKm * M_PER_KM * (1 - PLAN_FF_WU_SLACK_FRAC)
    cands = keep(candidates(prep, repM as number, true, minStart))
    demote = new Set(cands.filter(c => c[0] <= thr && !standsOut(prep, c[1], c[2])).map(c => pairKey(c[1], c[2])))
    picks = select(prep, cands, 1, 0, demote)
  } else {
    const rest = finitePos(p.rest_sec)
    const halfRest = rest ? PLAN_REST_FRAC * rest : 0
    const cap = reps > 1 && rest ? halfRest : null
    const length = (repM || repSec) as number
    const byDistance = !!repM
    if (kind === 'strides') minStart = (finitePos(p.wu_km) ?? 0) * M_PER_KM * PLAN_STRIDES_WU_MIN_FRAC
    cands = keep(candidates(prep, length, byDistance, minStart, cap))
    if (kind === 'strides') {
      demote = new Set(cands
        .filter(c => c[0] <= thr && flankFast(prep, c, length, byDistance, easy, thr))
        .map(c => pairKey(c[1], c[2])))
    } else {
      const fails = reps > 1
        ? (c: Cand) => inLongerBlock(prep, c[1], c[2], rest)
        : (c: Cand) => !standsOut(prep, c[1], c[2])
      demote = new Set(cands.filter(c => c[0] <= thr && fails(c)).map(c => pairKey(c[1], c[2])))
    }
    picks = select(prep, cands, Math.trunc(reps), halfRest, demote)
  }

  let segments = picks.map(([, i, j]) => segment(prep, i, j, target, thr, !demote.has(pairKey(i, j))))
  if (kind === 'strides') {  // T-344: kurze Strides verwaessern das Fenster -> Stride-Suche, falls sie mehr findet
    const n = Math.trunc(reps)
    let alt = keep(stridePicks(prep, streams as ActivityStreams, n + (ohne?.length ?? 0), minStart))
      .map(([, i, j]) => segment(prep, i, j, target, thr))
    if (alt.length > n) {   // nur mit `ohne`: die schnellsten, zeitlich sortiert
      alt = [...alt].sort((a, b) => a.paceSec - b.paceSec).slice(0, n).sort((a, b) => a.startSec - b.startSec)
    }
    const nAlt = alt.filter(s => s.found).length   // eine einzelne Spitze ist kein Satz
    if (nAlt >= STRIDE_SERIES_MIN && nAlt > segments.filter(s => s.found).length) segments = alt
  } else if ((kind === 'intervals' || kind === 'tempo') && reps > 1 && segments.filter(s => s.found).length < reps) {
    const rest = finitePos(p.rest_sec)
    let through = seriesWithFastRest(prep, cands, Math.trunc(reps), rest, thr)
    if (!through.length) {
      through = continuousSeries(prep, Math.trunc(reps), (repM ?? repSec) as number, !!repM, rest, target, thr)
    }
    if (through.length === reps) {   // Serie als Ganzes erkannt: alle Teile zaehlen
      const teile = keep(through).map(([, i, j]) => ({ ...segment(prep, i, j, target, thr), found: true }))
      if (teile.length > segments.filter(s => s.found).length) segments = teile
    }
  }
  const found = segments.filter(s => s.found)
  const repPaces = found.map(s => s.paceSec)
  let fastest: number | null = segments.length ? Math.min(...segments.map(s => s.paceSec)) : null
  if (cands.length && kind !== 'test') {   // auch ein verworfenes Fenster ist das schnellste
    let m = cands[0][0]
    for (const c of cands) if (c[0] < m) m = c[0]
    fastest = pyRoundHalfEven(m)
  }
  const execution: ExecutionQualityResult | null = repPaces.length ? executionQuality(repPaces, target, tol) : null
  const reps_: MatchedRep[] = found.map(s => ({
    distanceM: s.distanceM, durationSec: s.durationSec, paceSec: s.paceSec, deltaSec: s.deltaSec, avgHr: s.avgHr,
  }))
  return {
    matched: found.length / reps >= PLAN_MATCHED_MIN_FRAC,
    plannedReps: reps,
    foundReps: found.length,
    reps: reps_,
    targetPaceSec: p.target_pace_sec as number,
    zone: p.zone as MatchBlocksToPlanResult['zone'],
    execution,
    label: label(found.length, p, repPaces, fastest, target),
    status: status(found.length, reps),
    segments,
    fastestPaceSec: fastest,
    source: 'plan',
    rejected: kind !== 'strides' && demote.size > 0 && found.length < reps,
  }
}

// ── Ergebnis-Status (T-344) ──────────────────────────────────────────────────

/** True, wenn aus den Daten keine Aussage folgen kann (keine Streams, Pace eingefroren/Spruenge). */
function paceDataBad(streams: ActivityStreams | null | undefined): boolean {
  if (!streams?.time?.length || !(streams.velocity_smooth?.length || streams.distance?.length)) return true
  const vel = streams.velocity_smooth
  if (!vel?.length) return false
  return dataQualityScore({ time: streams.time, velocity_smooth: vel } as ActivityStreams).score < DQ_PACE_MIN_SCORE
}

/** True, wenn die erkannte Belastung klar eine andere Form hat als die Vorgabe (Dauer je Belastung). */
function otherStructure(cls: WorkoutClassification, planned: Planned): boolean {
  const target = finitePos(planned.target_pace_sec), repM = finitePos(planned.rep_m)
  const repS = finitePos(planned.rep_sec) ?? (repM && target ? repM / M_PER_KM * target : null)
  if (!repS) return false
  const tempo = cls.tempoBlocks ?? []
  let blocks: { durationSec: number }[] = [...tempo, ...(cls.intervalBlocks ?? [])]
  if (!tempo.length && blocks.length < 2) {
    blocks = cls.strides ?? []
    if (blocks.length < STRIDE_SERIES_MIN) return false
  }
  const durs = blocks.map(b => b.durationSec).sort((a, b) => a - b)
  const ratio = durs[durs.length >> 1] / repS
  if (ratio < 1 / PLAN_OTHER_DUR_RATIO) return !(tempo.length && planned.reps === 1)
  return ratio > PLAN_OTHER_DUR_RATIO
}

/** Grenzfall: bestes Fenster knapp ueber der Schwelle oder Zieltempo wenigstens kurz erreicht. */
function nearTarget(streams: ActivityStreams, planned: Planned, fastest: number | null, vdot: unknown): boolean {
  const target = finitePos(planned.target_pace_sec)
  const zone = planned.zone as string
  const tol = (EXEC_TOL_BY_ZONE as Record<string, number>)[zone]
    ?? (EXEC_TOL_FALLBACK_BY_ZONE as Record<string, number | undefined>)[zone]
  if (target === null || tol === undefined) return true
  const anchor = anchorPaces(planned, vdot)
  const easy = anchor ? finitePos(anchor.E_high) : null
  let limit = target + PLAN_FOUND_TOL_FACTOR * tol
  limit = (easy ? Math.min(limit, easy) : limit) + tol
  if (easy) limit = Math.min(limit, easy)
  if (fastest !== null && fastest <= limit) return true
  const reached = target + tol
  if (planned.kind === 'strides') {
    return findStrides(streams.time, streams.velocity_smooth, Math.trunc(Number(planned.reps) || 0))
      .some(s => M_PER_KM / s.avgV <= reached)
  }
  const repM = finitePos(planned.rep_m), repSec = finitePos(planned.rep_sec)
  const prep = prepare(streams, easy, null)
  if (prep === null || !(repM || repSec)) return true
  return candidates(prep, PLAN_SHORT_WINDOW_FRAC * ((repM || repSec) as number), !!repM).some(c => c[0] <= reached)
}

/** Python `_recording_gap`: >= 10 % der Laufzeit fehlen, obwohl laut Distanz weitergelaufen wurde. */
function recordingGap(streams: ActivityStreams): boolean {
  const t = streams.time ?? [], d = (streams.distance ?? []) as (number | null)[]
  if (t.length < 2 || d.length !== t.length) return false
  let lost = 0, paused = 0
  for (let k = 1; k < t.length; k++) {
    const dt = t[k] - t[k - 1], a = d[k - 1], b = d[k]
    if (dt <= DQ_GAP_S || a == null || b == null) continue
    if (b - a >= DQ_GAP_MOVING_MS * dt) lost += dt
    else paused += dt
  }
  return lost > 0 && lost >= DQ_GAP_MAX_SHARE * (t[t.length - 1] - t[0] - paused)
}

/** Python `_outcome` (Spec 2026-12-26 §4): nicht_gelaufen nur bei guten Daten ohne Grenzfall. */
function outcome(
  res: PlanMatchResult, cls: WorkoutClassification | null, planned: Planned,
  streams: ActivityStreams | null | undefined, vdot: unknown,
): ErgebnisStatus {
  if (res.status === 'found') return 'gefunden'
  if (streams && paceDataBad(streams)) return 'unsicher'
  if (res.status === 'partial' && !res.rejected) return 'teilweise'
  let c = cls
  if (!c && streams?.velocity_smooth?.length) {
    c = classifyWorkoutStructure(streams.time, streams.velocity_smooth, streams.heartrate, vdot as number | null)
  }
  if (c && otherStructure(c, planned)) return 'andere_einheit'
  if (res.status === 'partial') return 'teilweise'
  if (paceDataBad(streams) || res.source !== 'plan' || recordingGap(streams as ActivityStreams)
      || nearTarget(streams as ActivityStreams, planned, res.fastestPaceSec ?? null, vdot)) return 'unsicher'
  return 'nicht_gelaufen'
}

/** Python `plan_match_result_text`; "unsicher" behauptet nie, dass etwas nicht gelaufen wurde. */
export function planMatchResultText(match: PlanMatchResult | null): string | null {
  const found = match?.foundReps, planned = match?.plannedReps
  const target = finitePos(match?.targetPaceSec)
  const pace = target ? ` ${formatPace(target)}/km` : ''
  if (match?.korrektur) {   // T-348
    const k = match.korrektur, st = match.ergebnisStatus
    const da = match.reps.length, erfuellt = st === 'gefunden' || st === 'teilweise'
    const was = erfuellt && !found ? `${LABEL_NAMES[k.art]} wie geplant, im Verlauf keine Belastung gefunden`   // nur die Art bestätigt
      : erfuellt ? `${found} von ${planned} geplanten Belastungen${da < found! ? `, im Verlauf ${da || 'keine'} davon gefunden` : ''}`
      : st === 'nicht_gelaufen' && k.art !== 'locker' ? `keine der ${planned} geplanten Belastungen`   // alle entfernt
        : `${k.laenge_m || k.laenge_s ? labelText(k) : LABEL_NAMES[k.art]} statt der geplanten Einheit`
    return `Von dir korrigiert: ${was}.`
  }
  switch (match?.ergebnisStatus) {
    case 'gefunden':       return `Gefunden: ${found} von ${planned} geplanten Belastungen.`
    case 'teilweise':      return `Teilweise: ${found} von ${planned} geplanten Belastungen.`
    case 'nicht_gelaufen': return `Nicht gelaufen: Das Zieltempo${pace} wurde im Lauf nicht erreicht.`
    case 'andere_einheit': return 'Andere Einheit: Der Lauf hat eine andere Struktur als geplant.'
    case 'unsicher':       return 'Unsicher: Die geplante Einheit lässt sich nicht eindeutig erkennen.'
    default:               return null
  }
}

// ── Korrektur durch den Nutzer (T-348) ───────────────────────────────────────

/** Python `label_fits_plan`: gehoert die korrigierte Art zur geplanten Einheit? */
export function labelFitsPlan(planned: WorkoutStrukturDaten, art: LabelArt): boolean {
  const byZone = planned.zone === 'M' ? 'marathontempo' : 'schwelle'
  switch (planned.kind) {
    case 'intervals':  return art === 'intervalle' || ((planned.zone === 'T' || planned.zone === 'M') && art === byZone)
    case 'tempo':      return art === byZone || (art === 'intervalle' && (planned.reps || 1) > 1)
    case 'longrun_ff': return art === 'marathontempo'
    case 'test':       return art === 'test'
    case 'strides':    return art === 'strides'
    default:           return false
  }
}

type Spec = Planned & { kind: string; target_pace_sec: number }

/** Vorgabe mit der Länge des Nutzers; Dauerblock und Test suchen immer nach Strecke (Umrechnung im Soll-Tempo). */
function withLength(spec: Spec, label: RunLabel): Spec {
  let m = label.laenge_m ?? null, s = label.laenge_s ?? null
  if (s && (spec.kind === 'longrun_ff' || spec.kind === 'test')) {
    m = pyRoundHalfEven(s / spec.target_pace_sec * M_PER_KM); s = null
  }
  return m || s ? { ...spec, rep_m: m, rep_sec: s } : spec
}

/** false, wenn die Länge des Nutzers klar eine andere Einheit beschreibt (wie otherStructure). */
function lengthFits(planned: Planned, label: RunLabel): boolean {
  const target = finitePos(planned.target_pace_sec)
  if (!target || !(label.laenge_m || label.laenge_s)) return true
  const sek = (m: unknown, s: unknown) => finitePos(s) || (finitePos(m) ?? 0) / M_PER_KM * target
  const own = sek(label.laenge_m, label.laenge_s), plan = sek(planned.rep_m, planned.rep_sec)
  if (!plan) return true
  return own <= PLAN_OTHER_DUR_RATIO * plan && (planned.reps === 1 || own * PLAN_OTHER_DUR_RATIO >= plan)
}

/** Ergebnis ohne entfernte Segmente (reps = gefundene Segmente); ohne Segmentliste unverändert. */
function withoutRemoved(match: PlanMatchResult, ohne: OhneBlock[]): PlanMatchResult {
  if (!match.segments.length) return match
  const bleibt = match.segments.map(s => !isRemoved(s.startSec, s.endSec - s.startSec, ohne))
  const gefunden = bleibt.filter((_, i) => match.segments[i].found)
  const reps = match.reps.filter((_, i) => gefunden[i])
  return { ...match, segments: match.segments.filter((_, i) => bleibt[i]), reps, foundReps: reps.length }
}

/**
 * Python `match_with_label`: andere Art oder klar andere Länge als geplant -> andere_einheit (locker ->
 * nicht_gelaufen); passende Art -> Anzahl des Nutzers, sonst die gefundene; ohne beides gelaufen, aber
 * foundReps 0 (keine erfundene Zahl). Mit Verlauf wird wie bei einer Planvorgabe neu gesucht; das zählt bei angegebener Länge oder wenn es mehr findet. Entfernte
 * Blöcke entfallen immer, Wiederholungen bleiben Messwerte.
 */
export function matchWithLabel(
  match: PlanMatchResult | null, planned: WorkoutStrukturDaten, korrektur: RunLabel | null | undefined,
  streams?: ActivityStreams | null, vdot?: number | null,
): PlanMatchResult | null {
  if (!match || !korrektur?.art) return match
  const art = korrektur.art, plannedN = match.plannedReps, ohne = korrektur.ohne
  const p = planned as unknown as Spec
  const sized = !!(korrektur.laenge_m || korrektur.laenge_s)
  const fits = labelFitsPlan(planned, art) && lengthFits(p, korrektur)
  const spec = fits ? withLength({ ...p, reps: korrektur.anzahl || p.reps }, korrektur) : p
  let base = ohne ? withoutRemoved(match, ohne) : match
  if (fits && streams && (sized || ohne || korrektur.anzahl)) {
    let neu: PlanMatchResult | null
    try { neu = findPlannedSegments(streams, spec as unknown as WorkoutStrukturDaten, vdot, ohne) } catch { neu = null }
    if (neu && (sized || neu.foundReps > base.foundReps)) {
      const { reps, segments, foundReps, fastestPaceSec, source, rejected } = neu
      base = { ...base, reps, segments, foundReps, fastestPaceSec, source, rejected }
    }
  }
  const alle = base.reps
  const n = fits ? (korrektur.anzahl || base.foundReps || (ohne ? 0 : plannedN)) : 0
  const order = alle.map((_, i) => i)
  if (n < order.length) order.sort((a, b) => Math.abs(alle[a].deltaSec ?? 0) - Math.abs(alle[b].deltaSec ?? 0))
  const kept = new Set(order.slice(0, n))
  let k = 0
  const segments = base.segments.map(s => ({ ...s, found: s.found && kept.has(k++) }))
  const reps = alle.filter((_, i) => kept.has(i))
  const st = status(n, plannedN)
  const out: PlanMatchResult = {
    ...base, reps, segments, foundReps: korrektur.anzahl || base.foundReps ? n : 0, matched: n / plannedN >= PLAN_MATCHED_MIN_FRAC, status: st,
    korrektur: korrekturVon({ ...korrektur, art }),
    ergebnisStatus: !fits ? (art === 'locker' ? 'nicht_gelaufen' : 'andere_einheit')
      : st === 'found' ? 'gefunden' : st === 'partial' ? 'teilweise' : 'nicht_gelaufen',
  }
  const paces = reps.map(r => r.paceSec)
  if (reps.length !== match.reps.length || reps.some((r, i) => r !== match.reps[i])) {
    const zone = planned.zone as string
    const tol = (EXEC_TOL_BY_ZONE as Record<string, number>)[zone]
      ?? (EXEC_TOL_FALLBACK_BY_ZONE as Record<string, number | undefined>)[zone]
    const soll = finitePos(match.targetPaceSec)
    out.execution = paces.length && soll && tol ? executionQuality(paces, soll, tol) : null
  }
  const target = finitePos(planned.target_pace_sec)
  if (target && (finitePos(spec.rep_m) || finitePos(spec.rep_sec))) {
    out.label = label(out.foundReps, spec, paces, out.fastestPaceSec ?? null, target)
  }
  return out
}

const LABEL_SEARCH: Partial<Record<LabelArt, readonly [string, 'R' | 'I' | 'T' | 'M']>> = {
  strides: ['strides', 'R'], intervalle: ['intervals', 'I'], schwelle: ['tempo', 'T'],
  marathontempo: ['tempo', 'M'], test: ['test', 'T'],
}

/**
 * Python `find_labelled_blocks`: Belastungen im Verlauf suchen, wie der Nutzer sie angibt (für applyLabelToCls).
 * Vorgabe: Zonentempo der Art, Länge des Nutzers, sonst der Median der erkannten Belastungen. null ohne Suche.
 */
export function findLabelledBlocks(
  streams: ActivityStreams | null | undefined, cls: WorkoutClassification | null, label: RunLabel | null | undefined,
  vdot: number | null | undefined,
): IntervalBlock[] | null {
  const suche = label?.art ? LABEL_SEARCH[label.art] : undefined
  if (!suche || !label || !streams?.time?.length || !vdot || !(label.anzahl || label.laenge_m || label.laenge_s)) return null
  const [kind, zone] = suche
  const auto = [...cls?.intervalBlocks ?? [], ...cls?.tempoBlocks ?? [], ...cls?.strides ?? []]
  let spec = { kind, zone, target_pace_sec: trainingPaces(vdot)[zone], reps: 1 } as unknown as Spec
  if (label.laenge_m || label.laenge_s) spec = withLength(spec, label)
  else if (auto.length && kind !== 'test') spec.rep_sec = auto.map(b => b.durationSec).sort((a, b) => a - b)[auto.length >> 1]
  else return null
  let reps = 1
  if (kind === 'strides' || kind === 'intervals') {
    const one = finitePos(spec.rep_sec) || (spec.rep_m as number) / M_PER_KM * spec.target_pace_sec
    const t = streams.time
    reps = Math.max(1, Math.min(LABEL_MAX_COUNT, Math.floor((t[t.length - 1] - t[0]) / one)))
  } else if (kind === 'tempo') reps = Math.max(1, auto.length)
  spec.reps = label.anzahl || reps
  try {
    const res = findPlannedSegments(streams, spec as unknown as WorkoutStrukturDaten, vdot, label.ohne)
    return (res?.segments ?? []).filter(s => s.found).map(s => ({
      startSec: s.startSec, durationSec: s.durationSec, avgPaceSec: s.paceSec, avgHr: s.avgHr, distanceM: s.distanceM,
      zone: zone as IntervalBlock['zone'],   // 'R' nur bei Strides, dort entfaellt die Zone in applyLabelToCls
    }))
  } catch { return null }
}

// ── Fassade ──────────────────────────────────────────────────────────────────

/**
 * Zwilling von streams_plan_match.match_blocks_to_plan: zuerst findPlannedSegments; ohne Streams,
 * bei nicht unterstuetzter Art oder Fehler der generische Abgleich (analytics.matchBlocksGeneric)
 * ergaenzt um status, segments=[] und source 'generic'. null bei planned=null.
 */
export function matchBlocksToPlan(
  cls: WorkoutClassification | null,
  planned: WorkoutStrukturDaten | null | undefined,
  streams: ActivityStreams | null | undefined,
  vdot?: number | null,
): PlanMatchResult | null {
  if (!planned) return null
  let res: PlanMatchResult | null = null
  if (streams) {
    try { res = findPlannedSegments(streams, planned, vdot) } catch { res = null }
  }
  if (res !== null) return { ...res, ergebnisStatus: outcome(res, cls, planned as Planned, streams, vdot) }
  const legacy = matchBlocksGeneric(cls, planned, streams ?? null)
  if (legacy === null) return null
  const out: PlanMatchResult = {
    ...legacy, status: status(legacy.foundReps, legacy.plannedReps), segments: [], source: 'generic',
  }
  return { ...out, ergebnisStatus: outcome(out, cls, planned as Planned, streams, vdot) }
}

// ── Anzeige-Texte (Desktop app_ui/workout.py, T-306) ─────────────────────────

/** Header-Labels je Plan-Art (Desktop app_context._PLAN_KIND_HEADER_LABELS). */
export const PLAN_KIND_HEADER_LABELS: Partial<Record<WorkoutStrukturDaten['kind'], string>> = {
  intervals:  '🔄 Intervall-Einheit',
  tempo:      '🔥 Tempo',
  longrun_ff: '🏁 MP-Finish',
  strides:    '⚡ Strides',
  test:       '🎯 Test',
}

/** „9-km“, „1,5-km“, „100-m“ bzw. „20-min“ aus rep_m/rep_sec (Desktop `_rep_unit`). */
export function repUnit(planned: WorkoutStrukturDaten): string {
  const repM = finitePos(planned.rep_m), repSec = finitePos(planned.rep_sec)
  if (repM) {
    if (repM >= 1000) return `${String(repM / 1000).replace('.', ',')}-km`
    return `${pyRoundHalfEven(repM)}-m`
  }
  if (repSec) return `${pyRoundHalfEven(repSec / 60)}-min`
  return 'geplanten'
}

const OPEN_OUTCOMES: Partial<Record<ErgebnisStatus, string>> = { unsicher: 'unsicher', andere_einheit: 'andere Einheit' }

export function isOpenOutcome(match: PlanMatchResult): boolean {
  return !!match.korrektur || !!match.ergebnisStatus && match.ergebnisStatus in OPEN_OUTCOMES
}

/** Klartext fuer partial/missed (null bei found bzw. ohne Status). Desktop `_plan_match_status_text`. */
export function planMatchStatusText(match: PlanMatchResult, planned: WorkoutStrukturDaten): string | null {
  if (match.korrektur) return planMatchResultText(match)
  if (match.status !== 'partial' && match.status !== 'missed') return null
  if (isOpenOutcome(match)) return planMatchResultText(match)   // T-344: nie „nicht gefunden“ behaupten
  const unit = repUnit(planned)
  const target = planned.target_pace_sec || match.targetPaceSec
  const soll = target ? ` (Soll ${formatPace(target)}/km)` : ''
  const plannedN = match.plannedReps || planned.reps || 1
  let head: string, tail: string
  if (match.status === 'missed') {
    head = plannedN === 1
      ? `Geplanter ${unit}-Block nicht gefunden`
      : `Keiner der ${plannedN} geplanten ${unit}-Blöcke gefunden`
    const fastest = match.fastestPaceSec
    tail = fastest ? `schnellstes ${unit}-Fenster ${formatPace(fastest)}/km` : `kein ${unit}-Fenster im Lauf`
  } else {
    head = `Nur ${match.foundReps ?? 0} von ${plannedN} geplanten ${unit}-Blöcken gefunden`
    const missed = (match.segments ?? []).filter(s => !s.found && s.paceSec != null).map(s => s.paceSec)
    if (!missed.length) return head + soll
    tail = `schnellstes verfehltes ${unit}-Fenster ${formatPace(Math.min(...missed))}/km`
  }
  return `${head} – ${tail}${soll}`
}

/** Klammer-Text im Header: found -> Label-Kopf, partial „3/4 gefunden“, missed „nicht gefunden“. */
export function planMatchHeaderSuffix(match: PlanMatchResult): string {
  if (match.korrektur) {
    const was = match.foundReps > 0 ? `${match.foundReps}/${match.plannedReps}` : LABEL_NAMES[match.korrektur.art]
    return `${was}, von dir korrigiert`
  }
  if (isOpenOutcome(match)) return OPEN_OUTCOMES[match.ergebnisStatus!]!
  if (match.status === 'missed') return match.ergebnisStatus === 'nicht_gelaufen' ? 'nicht gelaufen' : 'nicht gefunden'
  if (match.status === 'partial') return `${match.foundReps ?? 0}/${match.plannedReps ?? 0} gefunden`
  return String(match.label ?? '').split(' · ')[0]
}
