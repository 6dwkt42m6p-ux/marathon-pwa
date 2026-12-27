// Inhalt: Workout-Struktur-Klassifikation (v6) und Stride-Auswertung aus Streams.
// Zweck: Geschwindigkeits-Stream -> easy/strides/intervals/tempo/mixed + Bloecke mit Zone;
//   Strides aus ./strides (eigene Suche, T-344), Marathontempo ohne Plan. VDOT-Anker fuer die Easy-Baseline.
// Einstieg: classifyWorkoutStructure, detectStrides, CLS_VERSION, WorkoutClassification,
//   IntervalBlock, TempoBlock, StrideAnalysis; T-308: intervalSeries, slowRunS (+ bisect*, auch von
//   planMatch genutzt), MERGE_SLOW_FRAC / INTERVAL_* (Merge echte Pause, Intervall-Serie).
// Paritaet (T-171): handgepflegter Zwilling von streams_classify.py. Golden-Fixtures
//   tests/fixtures/parity/ via parity.test.ts — Python ist Referenz; Schwellen/Branch-Reihenfolge nur
//   zusammen mit Python aendern.
// Regeln: importiert ../vdot, ../pyRound, ./strides, ./types.
import type { LabelArt } from './labels'
import { trainingPaces } from '../vdot'
import { pyRound, pyRoundHalfEven } from '../pyRound'
import { findStrides, secondGrid, strideGroups, STRIDE_MAX_S, STRIDE_SERIES_MIN, type StrideSpan } from './strides'
import type { ActivityStreams } from './types'

// T-308 (Zwilling streams_classify): Block-Merge misst die echte Pause wie T-263
// (Rohtempo < 90 % des langsameren blockwuerdigen Nachbarblocks).
export const MERGE_SLOW_FRAC = 0.90
// T-308: Serie aus >= 3 Tempo-langen Bloecken aehnlicher Dauer mit Trabpause >= 1/4 der Blockdauer
// = Intervalle (z.B. 1000er). Nur Verhaeltnisse/Anzahl, keine Distanzen (T-011).
export const INTERVAL_SERIES_MIN = 3
export const INTERVAL_REST_RATIO = 0.25
export const INTERVAL_DUR_SPREAD = 1.5
// Ohne VDOT-Anker: I-Bereich ab Mitte der _paceZone-Grenzen T (1.10) und I (1.20) relativ zur Baseline.
export const INTERVAL_I_REL = (1.10 + 1.20) / 2
// streams_classify._TEST_SEGMENT_SPIKE_TOL_S: schnelle Ausreisser <= 5 s unterbrechen eine Pause nicht.
export const TEST_SEGMENT_SPIKE_TOL_S = 5
// Algorithmus-Stand wie streams_classify.CLS_VERSION (die PWA cached keine Klassifikation).
export const CLS_VERSION = 3
// T-344: Serie mit mittlerer Dauer ab hier = Intervalle statt Strides.
const SERIES_INTERVAL_MIN_S = 35
// T-344: Intervallbloecke unter 3 min zaehlen nur ab T-Pace + Toleranz der Intervallzone.
const SHORT_BLOCK_TOL_S = 12
const SAME_PACE_FRAC = 0.95          // Block ab diesem Anteil des Spitzen-Tempos = dieselbe Belastung
// T-344: Marathontempo ohne Plan.
const MP_MIN_S = 900                 // ohne Plan erst ab 15 min
export const MP_FASTER_THAN_REST = 1.04
const MP_SMOOTH_S = 30               // halbes Fenster (60 s)
const MP_BRIDGE_S = 25               // kurze Einbrueche unterbrechen nicht
const MP_REST_MIN_S = 120
const TEMPO_MOVING_MS = 1.8          // darunter Gehen/Stehen, zaehlt nicht zum "Rest"

export function bisectLeft(a: number[], x: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m }
  return lo
}

export function bisectRight(a: number[], x: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (x < a[m]) hi = m; else lo = m + 1 }
  return lo
}

function runLen(time: number[], startI: number, lastI: number): number {
  const nxt = Math.min(lastI + 1, time.length - 1)
  return time[nxt] - time[startI]
}

/** Python `_slow_run_s`: laengste Phase mit velocity < thr in [loT, hiT], Spikes <= 5 s toleriert. */
export function slowRunS(time: number[], vel: number[], loT: number, hiT: number, thr: number): number {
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

/**
 * Python `_interval_series`: Serien-Kandidaten unter den Tempo-Bloecken (Struktur; Tempo-Pruefung
 * im Aufrufer). >= INTERVAL_SERIES_MIN Nachbarn, Dauer-Verhaeltnis <= INTERVAL_DUR_SPREAD,
 * echte Pause pauses[i] >= INTERVAL_REST_RATIO x mittlere Paar-Dauer. T-308.
 */
export function intervalSeries(tempoBlocks: { durationSec: number }[], pauses: number[]): number[][] {
  const out: number[][] = []
  let run: number[] = tempoBlocks.length > 0 ? [0] : []
  for (let i = 1; i < tempoBlocks.length; i++) {
    const da = tempoBlocks[i - 1].durationSec, db = tempoBlocks[i].durationSec
    const similar = Math.min(da, db) > 0 && Math.max(da, db) <= INTERVAL_DUR_SPREAD * Math.min(da, db)
    if (similar && pauses[i] >= INTERVAL_REST_RATIO * (da + db) / 2) { run.push(i); continue }
    if (run.length >= INTERVAL_SERIES_MIN) out.push(run)
    run = [i]
  }
  if (run.length >= INTERVAL_SERIES_MIN) out.push(run)
  return out
}

// ── Strides / Marathontempo (T-344) ──────────────────────────────────────────

/** Python `_without_strides`: Geschwindigkeit ohne die Stride-Serien (Spanne = Tempo der Raender). */
function withoutStrides(t: number[], vel: number[], found: StrideSpan[]): number[] {
  const out = [...vel]
  for (const group of strideGroups(found)) {
    if (group.reduce((a, c) => a + c.durS, 0) / group.length >= SERIES_INTERVAL_MIN_S) continue
    for (const c of group) {
      const i = bisectLeft(t, c.startS)
      const j = Math.min(bisectLeft(t, c.endS), t.length)
      const edge = Math.min(vel[Math.max(i - 1, 0)], vel[Math.min(j, t.length - 1)])
      for (let k = i; k < j; k++) out[k] = Math.min(vel[k], edge)
    }
  }
  return out
}

/** Python `_span_values`: [distanceM, avgHr] zwischen zwei Zeitpunkten; null ohne passenden Stream. */
function spanValues(t: number[], dist: number[] | null, hr: number[] | null, startS: number, endS: number):
  [number | null, number | null] {
  const i = bisectLeft(t, startS)
  const j = Math.max(i, Math.min(bisectLeft(t, endS), t.length - 1))
  const meters = dist ? pyRoundHalfEven(dist[j] - dist[i]) : null
  const beats = hr ? hr.slice(i, j + 1).filter(h => h > 0) : []
  return [meters, beats.length ? pyRound(beats.reduce((a, b) => a + b, 0) / beats.length, 1) : null]
}

interface Span { startSec: number; durationSec: number }

/** Python `_valid_speeds`: fehlende Messwerte (null, NaN, negativ) zaehlen als 0. */
export function validSpeeds(values: (number | null)[]): number[] {
  return values.map(v => (v != null && v >= 0 ? v : 0))
}

function overlaps(a: Span, b: Span): boolean {
  return a.startSec < b.startSec + b.durationSec && b.startSec < a.startSec + a.durationSec
}

/** Python `_stride_blocks`: Funde der Stride-Suche -> [strides, intervalBlocks]. */
function strideBlocks(
  found: StrideSpan[], t: number[], dist: number[] | null, hr: number[] | null, baseSpeed: number,
  shortMinMs: number, blocks: (Span & { avgPaceSec: number })[],
): [WorkoutStrideSegment[], IntervalBlock[]] {
  const inside = (c: StrideSpan) => {
    const mid = (c.startS + c.endS) / 2
    return blocks.some(b => b.startSec <= mid && mid <= b.startSec + b.durationSec
      && b.durationSec > Math.max(STRIDE_MAX_S, 2 * c.durS)
      && 1000 / b.avgPaceSec >= SAME_PACE_FRAC * c.avgV)
  }
  const strides: WorkoutStrideSegment[] = []
  const reps: IntervalBlock[] = []
  for (const group of strideGroups(found.filter(c => !inside(c)))) {
    if (group.length < STRIDE_SERIES_MIN) continue
    const isInterval = group.reduce((a, c) => a + c.durS, 0) / group.length >= SERIES_INTERVAL_MIN_S
    for (const c of group) {
      const [meters, avgHr] = spanValues(t, dist, hr, c.startS, c.endS)
      if (!isInterval) {
        strides.push({ startSec: c.startS, durationSec: c.durS, peakSpeedMs: pyRound(c.peakV, 3),
          avgSpeedMs: pyRound(c.avgV, 3), distanceM: meters })
      } else if (c.avgV >= shortMinMs) {
        reps.push({ startSec: c.startS, durationSec: c.durS, avgPaceSec: pyRoundHalfEven(1000 / c.avgV), avgHr,
          zone: _paceZone(c.avgV, baseSpeed), distanceM: meters })
      }
    }
  }
  return [strides, reps]
}

/** Python `_cut_out`: Teilstuecke von [a, b) (Sekunden ab t0), die in keinem Block liegen. */
function cutOut(a: number, b: number, t0: number, blocks: Span[]): [number, number][] {
  let pieces: [number, number][] = [[a, b]]
  for (const x of blocks) {
    const lo = Math.floor(x.startSec - t0)
    const hi = Math.ceil(x.startSec + x.durationSec - t0)
    pieces = pieces.flatMap(([p, q]) =>
      ([[p, Math.min(q, lo)], [Math.max(p, hi), q]] as [number, number][]).filter(([u, v]) => u < v))
  }
  return pieces
}

/** Python `_marathon_block`: Bloecke >= 15 min in der M-Zone, >= 4 % schneller als der Rest, ohne vorhandene Bloecke. */
function marathonBlocks(
  t: number[], vel: number[], dist: number[] | null, hr: number[] | null,
  paces: Record<string, number>, blocks: Span[],
): TempoBlock[] {
  const grid = secondGrid(t, vel)
  if (grid.length < MP_MIN_S + MP_REST_MIN_S) return []
  const pre = [0]
  for (const v of grid) pre.push(pre[pre.length - 1] + v)
  const n = grid.length
  const slowMs = 2000 / (paces['M'] + paces['E_high'])
  const fastMs = 2000 / (paces['M'] + paces['T'])
  const runs: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - MP_SMOOTH_S), hi = Math.min(n, i + MP_SMOOTH_S)
    if ((pre[hi] - pre[lo]) / (hi - lo) < slowMs) continue
    const last = runs[runs.length - 1]
    if (last && i - last[1] <= MP_BRIDGE_S) last[1] = i + 1
    else runs.push([i, i + 1])
  }
  const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0)
  for (const [a, b] of runs.sort((x, y) => (x[0] - x[1]) - (y[0] - y[1]))) {
    if (b - a < MP_MIN_S) break
    const rest = [...grid.slice(0, a), ...grid.slice(b)].filter(v => v > TEMPO_MOVING_MS)
    if (rest.length < MP_REST_MIN_S) continue
    const found: TempoBlock[] = []
    for (const [p, q] of cutOut(a, b, t[0], blocks)) {
      const inner = grid.slice(p, q).filter(v => v > 0)
      if (q - p < MP_MIN_S || !inner.length) continue
      const mean = sum(inner) / inner.length
      if (mean < slowMs || mean < MP_FASTER_THAN_REST * sum(rest) / rest.length) continue
      const half = inner.length >> 1
      const first = sum(inner.slice(0, half)) / half
      const second = sum(inner.slice(half)) / (inner.length - half)
      const [meters, avgHr] = spanValues(t, dist, hr, t[0] + p, t[0] + q)
      found.push({ startSec: t[0] + p, durationSec: q - p, avgPaceSec: pyRoundHalfEven(1000 / mean),
        paceDeviation: pyRound((first / second - 1) * 100, 1), zone: mean <= fastMs ? 'M' : 'T', avgHr,
        distanceM: meters })
    }
    if (found.length) return found
  }
  return []
}

// ── Workout Classification v6 ───────────────────────────────────────────────

/**
 * Derive stable easy-baseline speed (m/s) from VDOT anchor.
 * Returns null when anchor is implausible (stale VDOT or wrong profile).
 * Plausibility gate: activity median must lie within ±40 % of VDOT-easy speed.
 */
function _vdotAnchor(vdot: number | null | undefined, activityMedianMs: number): number | null {
  if (vdot == null || isNaN(vdot)) return null
  try {
    const p = trainingPaces(vdot)
    const eHighSec = p['E_high']
    if (!eHighSec || !isFinite(eHighSec) || eHighSec <= 0) return null
    const easySpeedMs = 1000 / eHighSec  // convert sec/km → m/s
    if (activityMedianMs > 0) {
      const ratio = activityMedianMs / easySpeedMs
      // Athlete's activity must sit in easy–tempo range (0.6× to 1.4× easy speed)
      if (ratio < 0.60 || ratio > 1.40) return null
    }
    return easySpeedMs
  } catch {
    return null
  }
}

export interface WorkoutStrideSegment {
  startSec:    number
  durationSec: number
  peakSpeedMs: number  // m/s
  avgSpeedMs:  number  // m/s
  // T-248: nur gesetzt, wenn ein Distanz-Stream mit passender Laenge uebergeben wurde
  // (sonst null) — spiegelt streams.py distance_m 1:1, deshalb kein optionales Feld.
  distanceM:   number | null
}

export interface IntervalBlock {
  startSec:   number
  durationSec: number
  avgPaceSec: number   // sec/km
  avgHr?:     number | null
  // T-248: dito WorkoutStrideSegment.distanceM
  distanceM:  number | null
  // T-193: aus _paceZone(avgMs, baseSpeed), fasst tatsaechliche Blockintensitaet. Optional
  // (nicht `?? "I"` erzwungen), damit handgebaute WorkoutClassification-Objekte ohne Streams
  // (z.B. Tests) weiter kompilieren -- sessionExecutionQuality faellt dann auf workoutType zurueck.
  zone?:      'I' | 'T' | 'M'
}

export interface TempoBlock {
  startSec:     number
  durationSec:  number
  avgPaceSec:   number   // sec/km
  paceDeviation: number  // drift %, end vs start
  // T-248: wie interval_blocks — Docstring in streams.py versprach avg_hr fuer Tempo-Bloecke
  // schon vorher, das Feld fehlte. Gleiches Optional-Muster wie IntervalBlock.avgHr.
  avgHr?:       number | null
  distanceM:    number | null
  zone?:        'I' | 'T' | 'M'   // T-193: dito
}

// T-193: Zone-Label relativ zur Easy-Baseline des Laufs (faithful port von streams._pace_zone).
// >=20% schneller als Baseline -> I, >=10% -> T, sonst M.
function _paceZone(avgMs: number, baseSpeed: number): 'I' | 'T' | 'M' {
  if (baseSpeed <= 0 || avgMs <= 0) return 'M'
  const ratio = avgMs / baseSpeed
  if (ratio >= 1.20) return 'I'
  if (ratio >= 1.10) return 'T'
  return 'M'
}

export interface WorkoutClassification {
  workoutType:    'easy' | 'strides' | 'intervals' | 'tempo' | 'mixed'
  strides:        WorkoutStrideSegment[]
  intervalBlocks: IntervalBlock[]
  tempoBlocks:    TempoBlock[]
  korrektur?:     { art: LabelArt; anzahl?: number }   // T-348: gesetzt durch applyLabelToCls
}

export function classifyWorkoutStructure(
  timeStream: number[],
  rawVelocity: number[],
  heartrateStream?: number[],
  vdot?: number | null,
  // T-248: letzte Position, Default undefined → bit-identisches Verhalten fuer alle
  // bestehenden Aufrufer (analog streams.py distance_stream=None).
  distanceStream?: number[] | null,
): WorkoutClassification {
  const empty: WorkoutClassification = { workoutType: 'easy', strides: [], intervalBlocks: [], tempoBlocks: [] }
  const velocityStream = validSpeeds(rawVelocity)
  const n = velocityStream.length
  if (n < 10 || n !== timeStream.length) return empty
  const distOk = distanceStream != null && distanceStream.length === n

  // ── Step 1: ~25s rolling-window smoothing (time-based, matches streams.py) ──
  // Estimate sample rate from the time stream, then derive half-window in samples.
  const nForDt = Math.min(n - 1, 60)
  const rawDeltas: number[] = []
  for (let i = 0; i < nForDt; i++) {
    const d = timeStream[i + 1] - timeStream[i]
    if (d > 0) rawDeltas.push(d)
  }
  rawDeltas.sort((a, b) => a - b)
  const dtMedian = rawDeltas.length > 0 ? rawDeltas[Math.floor(rawDeltas.length / 2)] : 1.0
  // half-window ≈ 12 s on each side → total ~25 s
  const hw = Math.max(1, Math.round(12.0 / dtMedian))

  const stridesFound = findStrides(timeStream, velocityStream)
  const blockVel = withoutStrides(timeStream, velocityStream, stridesFound)  // Strides loesen keinen Block aus

  const smoothed: number[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - hw)
    const hi = Math.min(n, i + hw + 1)
    let sum = 0; let cnt = 0
    for (let j = lo; j < hi; j++) { sum += blockVel[j]; cnt++ }
    smoothed[i] = cnt > 0 ? sum / cnt : 0
  }

  // ── Step 2: Varianz-Gate — unterdrueckt nur die Block-Suche, nicht Strides/Marathontempo ──
  const posS = smoothed.filter(s => s > 0)
  if (posS.length === 0) return empty
  const meanS = posS.reduce((a, b) => a + b, 0) / posS.length
  if (meanS <= 0) return empty
  const varS = posS.reduce((a, b) => a + (b - meanS) ** 2, 0) / posS.length
  const uniform = Math.sqrt(varS) / meanS < 0.05

  // ── Step 3: Easy-Baseline ────────────────────────────────────────────────────
  // Priority 1 (VDOT anchor): VDOT-derived E_high speed when plausible.
  // Priority 2 (self-reference): p30–p35 percentile of smoothed distribution
  // (avoids median being pulled up by work-dominant fast blocks — core v5 fix).
  const sortedPos = [...posS].sort((a, b) => a - b)
  const actMedianMs = sortedPos[Math.floor(sortedPos.length / 2)] ?? 0

  const anchoredBase = _vdotAnchor(vdot, actMedianMs)
  let baseSpeed: number
  if (anchoredBase !== null) {
    baseSpeed = anchoredBase
  } else {
    const p30idx = Math.max(0, Math.floor(sortedPos.length * 0.30) - 1)
    const p35idx = Math.max(0, Math.floor(sortedPos.length * 0.35) - 1)
    baseSpeed = (sortedPos[p30idx] + sortedPos[p35idx]) / 2
  }
  if (baseSpeed <= 0) return empty

  const paces: Record<string, number> | null = anchoredBase !== null ? trainingPaces(vdot as number) : null
  const shortMinMs = paces ? 1000 / (paces['T'] + SHORT_BLOCK_TOL_S) : baseSpeed * 1.10

  // Hysteresis: enter at +10%, exit at +5%
  const enterThr = baseSpeed * 1.10
  const exitThr  = baseSpeed * 1.05

  // ── Step 4: Hysteresis state machine to find elevated-pace blocks ───────────
  const rawBlocks: [number, number][] = []   // [startIdx, endIdx]
  let inBlock = false
  let blkStart = 0
  for (let i = 0; i < (uniform ? 0 : n); i++) {
    const s = smoothed[i]
    if (!inBlock) {
      if (s >= enterThr) { inBlock = true; blkStart = i }
    } else {
      if (s < exitThr) { inBlock = false; rawBlocks.push([blkStart, i - 1]) }
    }
  }
  if (inBlock) rawBlocks.push([blkStart, n - 1])

  // ── Step 5: Merge ueber die echte Langsam-Phase (<= 25 s, T-308) + Merge-Guard (≥45s) ────
  // T-308: max. echte Langsam-Phase = Glaettungsfenster (2 x 12 s + 1 Sample ~ 25 s): eine kuerzere Pause
  // bildet die geglaettete Kurve nicht als eigene Erholung ab (Ampel/Wende); Trabpausen >= 30 s trennen (T-165).
  const MERGE_GAP_S = 25
  const MERGE_MIN_S = 45

  const blockMean = (bs: number, be: number): number => {
    let sum = 0, cnt = 0
    for (let j = bs; j <= be && j < n; j++) { sum += smoothed[j]; cnt++ }
    return cnt > 0 ? sum / cnt : 0
  }

  const mergedBlocks: [number, number][] = rawBlocks.slice(0, 1)
  for (let k = 1; k < rawBlocks.length; k++) {
    const [s2, e2] = rawBlocks[k]
    const [s1, e1] = mergedBlocks[mergedBlocks.length - 1]
    const durTail = timeStream[e1] - timeStream[s1]
    const durNext = timeStream[e2] - timeStream[s2]
    // T-308: echte Langsam-Phase (Rohtempo < 90 % des langsameren blockwuerdigen Nachbarn) statt
    // Abstand der Hysterese-Grenzen; kurze Nachbarn setzen den Massstab nicht (sonst zaehlt Einlaufen nie als Pause).
    const worthy: number[] = []
    if (durTail >= MERGE_MIN_S) worthy.push(blockMean(s1, e1))
    if (durNext >= MERGE_MIN_S) worthy.push(blockMean(s2, e2))
    let merge = false
    if (worthy.length > 0) {
      const refMs = Math.min(...worthy) * MERGE_SLOW_FRAC
      merge = slowRunS(timeStream, velocityStream, timeStream[e1], timeStream[s2], refMs) <= MERGE_GAP_S
    }
    if (merge) {
      mergedBlocks[mergedBlocks.length - 1] = [s1, e2]
    } else {
      mergedBlocks.push([s2, e2])
    }
  }

  // ── Step 6: Classify each merged block by duration ──────────────────────────
  const MIN_TEMPO_S    = 180   // ≥ 3 min → tempo
  const MIN_INTERVAL_S = 45   // ≥ 45 s  → interval

  const hrUsable = (() => {
    if (!heartrateStream || heartrateStream.length !== n) return false
    const nValid = heartrateStream.filter(h => h > 0).length
    return nValid / n >= 0.40
  })()

  let intervalBlocks: IntervalBlock[] = []
  let tempoBlocks:    TempoBlock[]    = []
  const tempoIdx:     [number, number, number][] = []                   // (startI, endI, avgMs) je Tempo-Block

  for (const [blkS, blkE] of mergedBlocks) {
    const segT  = timeStream[blkE] - timeStream[blkS]
    const segV  = smoothed.slice(blkS, blkE + 1)
    const avgMs = segV.length > 0 ? segV.reduce((a, b) => a + b, 0) / segV.length : 0
    const paceSec = avgMs > 0 ? Math.round(1000 / avgMs) : 0

    let avgHr: number | null = null
    if (hrUsable && heartrateStream) {
      const hrSeg = heartrateStream.slice(blkS, blkE + 1).filter(h => h > 0)
      // T-248: 1 Nachkommastelle wie Python round(seg_hr, 1) — bisher rundete Math.round()
      // auf ganze bpm; fuer tempoBlocks (neue Fixtures mit z.B. 182.7 bpm) faellt der
      // Float-Toleranzvergleich (1e-6) sonst durch. Betrifft auch intervalBlocks (latent,
      // keine bisherige Fixture mit non-empty interval_blocks deckte es auf).
      if (hrSeg.length > 0) avgHr = Math.round((hrSeg.reduce((a, b) => a + b, 0) / hrSeg.length) * 10) / 10
    }

    // T-248: distance_m — nur gesetzt, wenn distanceStream mit passender Laenge da ist,
    // sonst null (spiegelt streams.py dist_ok exakt).
    // T-307: half-to-even wie Python round() — 0,1-m-Distanzen ergeben echte .5-Gleichstaende (18.10.: 294.5 -> 294).
    const segDistanceM = distOk ? pyRoundHalfEven(distanceStream![blkE] - distanceStream![blkS]) : null

    if (segT < MIN_INTERVAL_S) continue  // kurze Spitzen sind Sache der Stride-Suche

    if (segT < MIN_TEMPO_S) {
      // 45s–179s → interval block
      if (paceSec > 0 && avgMs >= shortMinMs) {
        intervalBlocks.push({ startSec: timeStream[blkS], durationSec: Math.round(segT), avgPaceSec: paceSec, avgHr, zone: _paceZone(avgMs, baseSpeed), distanceM: segDistanceM })
      }
    } else {
      // ≥ 180s → tempo block (pace drift: intra-block, first vs second half)
      if (paceSec > 0) {
        const rawSeg = velocityStream.slice(blkS, blkE + 1)
        const half = Math.floor(rawSeg.length / 2)
        let paceDeviation = 0
        if (half > 0) {
          const firstHalf  = rawSeg.slice(0, half)
          const secondHalf = rawSeg.slice(half)
          const avgFirst  = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length
          const avgSecond = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length
          if (avgFirst > 0 && avgSecond > 0) {
            // T-171: streams.py rundet die beiden Haelften-Paces auf GANZE SEKUNDEN,
            // bevor es die Prozentdifferenz bildet. Ohne dieses Zwischenrunden lieferten
            // die Ports auf denselben Streams unterschiedliche Drift-Werte (gemessen an
            // 5×1000m: 3.3/-2.6/0.6 hier gegen 3.6/-2.7/0.4 dort). Python ist die
            // Referenz, also wird hier angeglichen — dass das Zwischenrunden bei ~259 s/km
            // rund 0.4 % Quantisierung einbaut und damit in derselben Groessenordnung wie
            // die gemeldete Drift liegt, ist ein eigener Befund (siehe T-171-Notiz), aber
            // eine Aenderung BEIDER Seiten und deshalb nicht Teil dieses Tickets.
            const pFirst  = Math.round(1000 / avgFirst)
            const pSecond = Math.round(1000 / avgSecond)
            paceDeviation = Math.round((pSecond - pFirst) / pFirst * 100 * 10) / 10
          }
        }
        tempoIdx.push([blkS, blkE, avgMs])
        tempoBlocks.push({ startSec: timeStream[blkS], durationSec: Math.round(segT), avgPaceSec: paceSec, paceDeviation, zone: _paceZone(avgMs, baseSpeed), avgHr, distanceM: segDistanceM })
      }
    }
  }

  // ── T-308: Tempo-lange Reps mit echter Trabpause und I-Tempo = Intervalle ────
  const pauses: number[] = [0]
  for (let i = 1; i < tempoIdx.length; i++) {
    pauses.push(slowRunS(timeStream, velocityStream, timeStream[tempoIdx[i - 1][1]], timeStream[tempoIdx[i][0]],
      Math.min(tempoIdx[i - 1][2], tempoIdx[i][2]) * MERGE_SLOW_FRAC))
  }
  let iThr: number
  if (paces) {
    iThr = (1000 / paces['T'] + 1000 / paces['I']) / 2
  } else {
    iThr = baseSpeed * INTERVAL_I_REL
  }
  const series = new Set<number>()
  for (const run of intervalSeries(tempoBlocks, pauses)) {
    const speeds = run.map(i => tempoIdx[i][2]).sort((a, b) => a - b)
    if (speeds[Math.floor(speeds.length / 2)] >= iThr) run.forEach(i => series.add(i))
  }
  if (series.size > 0) {
    tempoBlocks.forEach((b, i) => {
      if (!series.has(i)) return
      intervalBlocks.push({ startSec: b.startSec, durationSec: b.durationSec, avgPaceSec: b.avgPaceSec, avgHr: b.avgHr, zone: b.zone, distanceM: b.distanceM })
    })
    tempoBlocks = tempoBlocks.filter((_, i) => !series.has(i))
    intervalBlocks.sort((a, b) => a.startSec - b.startSec)
  }

  const hrOk = hrUsable && heartrateStream ? heartrateStream : null
  const distArr = distOk ? distanceStream! : null
  const [foundStrides, foundReps] = strideBlocks(
    stridesFound, timeStream, distArr, hrOk, baseSpeed, shortMinMs, [...tempoBlocks, ...intervalBlocks])
  // T-344: keine Zeit zaehlt doppelt — Tempobloecke haben Vorrang vor Wiederholungen der Stride-Suche
  const seriesIntervals = foundReps.filter(r => !tempoBlocks.some(b => overlaps(r, b)))
  if (foundStrides.length || seriesIntervals.length) {
    const explained: Span[] = [...foundStrides, ...seriesIntervals]
    intervalBlocks = [...intervalBlocks.filter(b => !explained.some(c => overlaps(b, c))), ...seriesIntervals]
      .sort((a, b) => a.startSec - b.startSec)
  }

  if (paces) {
    const mp = marathonBlocks(timeStream, blockVel, distArr, hrOk, paces, [...tempoBlocks, ...intervalBlocks])
    tempoBlocks = [...tempoBlocks, ...mp].sort((a, b) => a.startSec - b.startSec)
  }
  // Spitzen innerhalb eines Tempoblocks gehoeren zu diesem (Intervallbloecke sind oben schon ersetzt)
  const strides = foundStrides.filter(s => !tempoBlocks.some(b => {
    const mid = s.startSec + s.durationSec / 2
    return b.startSec <= mid && mid <= b.startSec + b.durationSec
  }))

  // ── Determine workoutType from what was found ────────────────────────────────
  const hasStrides   = strides.length > 0
  const hasIntervals = intervalBlocks.length > 0
  const hasTempo     = tempoBlocks.length > 0
  const typeCount    = [hasStrides, hasIntervals, hasTempo].filter(Boolean).length

  let workoutType: WorkoutClassification['workoutType']
  if (typeCount === 0)       workoutType = 'easy'
  else if (typeCount > 1)    workoutType = 'mixed'
  else if (hasStrides)       workoutType = 'strides'
  else if (hasIntervals)     workoutType = 'intervals'
  else                       workoutType = 'tempo'

  return { workoutType, strides, intervalBlocks, tempoBlocks }
}

// ── Stride-Auswertung (dieselbe Suche wie die Erkennung, T-344) ──────────────

export interface StrideSegment {
  n:           number
  startSec:    number
  durationSec: number
  distanceM:   number | null
  peakPaceSec: number   // fastest point, sec/km
  avgPaceSec:  number   // average over segment
  peakHr:      number | null
}

export interface StrideAnalysis {
  strides:           StrideSegment[]
  strideCount:       number
  avgPeakPaceSec:    number | null   // T-171: null = keine Strides (wie streams.py)
  fastestPaceSec:    number | null   // T-171: dito
  avgRecoverySec:    number | null   // avg recovery gap between strides
}

/** Zwilling von streams_classify.detect_strides; _avgPaceSec bleibt fuer Aufrufer, wird nicht genutzt. */
export function detectStrides(
  streams: ActivityStreams,
  _avgPaceSec: number,
  vdot?: number | null,
): StrideAnalysis {
  const t = streams.time ?? []
  const hr = streams.heartrate
  const found = classifyWorkoutStructure(
    t, streams.velocity_smooth ?? [], hr, vdot, streams.distance as number[] | undefined,
  ).strides
  const strides: StrideSegment[] = found.map((s, i) => {
    const end = s.startSec + s.durationSec
    const beats = (hr ?? []).filter((h, k) => h && t[k] >= s.startSec && t[k] <= end)
    return {
      n: i + 1,
      startSec: s.startSec,
      durationSec: s.durationSec,
      distanceM: s.distanceM,
      peakPaceSec: pyRoundHalfEven(1000 / s.peakSpeedMs),
      avgPaceSec: pyRoundHalfEven(1000 / s.avgSpeedMs),
      peakHr: beats.length ? pyRoundHalfEven(Math.max(...beats)) : null,
    }
  })
  const paces = strides.map(s => s.peakPaceSec)
  const gaps = strides.slice(1).map((b, i) => b.startSec - strides[i].startSec - strides[i].durationSec)
  const mean = (xs: number[]) => xs.length ? pyRoundHalfEven(xs.reduce((a, b) => a + b, 0) / xs.length) : null
  return {
    strides,
    strideCount: strides.length,
    fastestPaceSec: paces.length ? Math.min(...paces) : null,
    avgPeakPaceSec: mean(paces),
    avgRecoverySec: mean(gaps),
  }
}
