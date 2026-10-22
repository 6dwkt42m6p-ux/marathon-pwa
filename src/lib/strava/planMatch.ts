// Inhalt: Plan-gefuehrte Segmentsuche — sucht die geplante Struktur (struktur_daten) direkt im Stream.
// Zweck: Zwilling von streams_plan_match.py (Python = Referenz, T-304/T-305): intervals/tempo (n schnellste
//   nicht ueberlappende Fenster der Rep-Laenge), longrun_ff (ein Fenster ab ~wu_km), test (T-191-Testsegment),
//   strides (isolierte Fenster nach wu_km). Fassade matchBlocksToPlan: Plan-Pfad, sonst generisch.
// Einstieg: findPlannedSegments, matchBlocksToPlan, testSegmentSpan, planMatchStatusText,
//   planMatchHeaderSuffix, PLAN_KIND_HEADER_LABELS, PLAN_MATCH_VERSION.
// Abschnitte: Konstanten · Easy-Anker · Stream-Vorbereitung · Fenster/Greedy · Testsegment · Ergebnis
//   · Fassade · Anzeige-Texte (T-306-Desktop-Texte).
// Paritaet (T-171/T-283): Stream-Fixtures tests/fixtures/parity (match_blocks_to_plan), Rundung wie Python
//   round() ueber ../pyRound. Konstanten nur Verhaeltnisse (T-011); Bewertung nur ueber executionQuality.
// Regeln: importiert ../analytics, ../vdot, ../pyRound, ./classify. NICHT im Index ./strava re-exportiert
//   (analytics importiert den Index -> Laufzeitzyklus, Gate importGraph.test.ts); Importe direkt hierher.
import {
  executionQuality, matchBlocksGeneric, EXEC_TOL_BY_ZONE, EXEC_TOL_FALLBACK_BY_ZONE,
  type ExecutionQualityResult, type MatchBlocksToPlanResult, type MatchedRep,
} from '../analytics'
import { trainingPaces, formatPace, ZONES, vo2AtVelocity, type ZoneKey } from '../vdot'
import { pyRound, pyRoundHalfEven } from '../pyRound'
import { classifyWorkoutStructure, type WorkoutClassification } from './classify'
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
export const PLAN_MATCH_VERSION = 1
const SUPPORTED_KINDS = ['intervals', 'tempo', 'longrun_ff', 'test', 'strides']
const M_PER_KM = 1000
const SEC_PER_MIN = 60

// streams_classify._TEST_SEGMENT_* (T-191/T-261/T-263)
const TEST_SEGMENT_MIN_DURATION_S = 180
const TEST_SEGMENT_MIN_DISTANCE_M = 1500
const TEST_SEGMENT_MAX_GAP_S = 45
const TEST_SEGMENT_GAP_SLOW_FRAC = 0.9
const TEST_SEGMENT_SPIKE_TOL_S = 5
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

export interface PlanMatchResult extends MatchBlocksToPlanResult {
  status:          'found' | 'partial' | 'missed'
  segments:        PlanSegment[]
  fastestPaceSec?: number | null
  source:          'plan' | 'generic'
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

interface Prep { n: number; t: number[]; d: number[]; mt: number[]; hs: number[]; hc: number[] }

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

function bisectLeft(a: number[], x: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m }
  return lo
}

function bisectRight(a: number[], x: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (x < a[m]) hi = m; else lo = m + 1 }
  return lo
}

function runLen(time: number[], startI: number, lastI: number): number {
  const nxt = Math.min(lastI + 1, time.length - 1)
  return time[nxt] - time[startI]
}

/** Python `_slow_run_s`: laengste Phase mit velocity < thr in [loT, hiT], Spikes <= 5 s toleriert. */
function slowRunS(time: number[], vel: number[], loT: number, hiT: number, thr: number): number {
  const i0 = bisectLeft(time, loT)
  const i1 = Math.min(bisectRight(time, hiT), time.length)
  let best = 0
  let start: number | null = null, lastSlow = -1
  for (let i = i0; i < i1; i++) {
    const v = vel[i]
    const slow = v !== null && v !== undefined && !Number.isNaN(v) && v < thr
    if (slow) {
      if (start === null) start = i
      lastSlow = i
      continue
    }
    if (start !== null && time[i] - time[lastSlow] > TEST_SEGMENT_SPIKE_TOL_S) {
      best = Math.max(best, runLen(time, start, lastSlow))
      start = null
    }
  }
  if (start !== null) best = Math.max(best, runLen(time, start, lastSlow))
  return best
}

export interface TestSegmentSpan { distanceM: number; durationS: number; startSec: number; endSec: number }

/** Zwilling von streams_classify._test_segment_span (Lage des T-191-Testsegments; LTHR nicht portiert). */
export function testSegmentSpan(streams: ActivityStreams | null | undefined, vdot: number | null): TestSegmentSpan | null {
  if (!streams) return null
  const time = streams.time, vel = streams.velocity_smooth, dist = streams.distance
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

  let picks: Cand[] = []
  let cands: Cand[] = []
  let demote = new Set<string>()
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
      if (j > i && prep.mt[j] > prep.mt[i] && prep.d[j] > prep.d[i]) picks = [[NaN, i, j]]
    }
    if (!picks.length) picks = select(prep, candidates(prep, repM as number, true), 1, 0)
  } else if (kind === 'longrun_ff') {
    const wuKm = finitePos(p.wu_km) ?? 0
    const minStart = wuKm * M_PER_KM * (1 - PLAN_FF_WU_SLACK_FRAC)
    picks = select(prep, candidates(prep, repM as number, true, minStart), 1, 0)
  } else {
    const rest = finitePos(p.rest_sec)
    const halfRest = rest ? PLAN_REST_FRAC * rest : 0
    const cap = reps > 1 && rest ? halfRest : null
    const length = (repM || repSec) as number
    const byDistance = !!repM
    let minStart = 0
    if (kind === 'strides') minStart = (finitePos(p.wu_km) ?? 0) * M_PER_KM * PLAN_STRIDES_WU_MIN_FRAC
    cands = candidates(prep, length, byDistance, minStart, cap)
    if (kind === 'strides') {
      demote = new Set(cands
        .filter(c => c[0] <= thr && flankFast(prep, c, length, byDistance, easy, thr))
        .map(c => pairKey(c[1], c[2])))
    }
    picks = select(prep, cands, Math.trunc(reps), halfRest, demote)
  }

  const segments = picks.map(([, i, j]) => segment(prep, i, j, target, thr, !demote.has(pairKey(i, j))))
  const found = segments.filter(s => s.found)
  const repPaces = found.map(s => s.paceSec)
  let fastest: number | null = segments.length ? Math.min(...segments.map(s => s.paceSec)) : null
  if (kind === 'strides' && cands.length) {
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
  }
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
  if (res !== null) return res
  const legacy = matchBlocksGeneric(cls, planned, streams ?? null)
  if (legacy === null) return null
  return { ...legacy, status: status(legacy.foundReps, legacy.plannedReps), segments: [], source: 'generic' }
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

/** Klartext fuer partial/missed (null bei found bzw. ohne Status). Desktop `_plan_match_status_text`. */
export function planMatchStatusText(match: PlanMatchResult, planned: WorkoutStrukturDaten): string | null {
  if (match.status !== 'partial' && match.status !== 'missed') return null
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
  if (match.status === 'missed') return 'nicht gefunden'
  if (match.status === 'partial') return `${match.foundReps ?? 0}/${match.plannedReps ?? 0} gefunden`
  return String(match.label ?? '').split(' · ')[0]
}
