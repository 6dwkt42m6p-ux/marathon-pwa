// T-124: Tests for four new analytics functions
// Test-first approach: expected values derived from coach.py formulas, not from the TS implementation.
// T-148: Tests for executionQuality / sessionExecutionQuality / dataQualityScore (faithful port).

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  intensityDistribution,
  zoneMinutesFromHist,
  stagnationCheck,
  vdotAdherenceCheck,
  aggregateStrideTrend,
  injuryRisk,
  rampZone,
  executionQuality,
  sessionExecutionQuality,
  dataQualityScore,
  matchBlocksGeneric,
  intensityBounds,
  LTHR_EASY_FRAC,
  LTHR_QUALITY_FRAC,
} from './analytics'
import { trainingPaces } from './vdot'
import { dailyLoadSeries, classifyWorkoutStructure } from './strava'
import type { RunSummary, StravaActivity } from './strava'
import type { WorkoutClassification, ActivityStreams } from './strava'
import type { WorkoutStrukturDaten } from './plan'

// ── T-148: executionQuality ───────────────────────────────────────────────────

describe('executionQuality', () => {
  it('on target consistent → sauber', () => {
    const r = executionQuality([240, 240, 241, 239, 240], 240, 12)!
    expect(r.timeInTargetPct).toBe(100)
    expect(Math.abs(r.repFadePct)).toBeLessThan(1)
    expect(r.verdict).toBe('sauber')
  })
  it('late fade flagged', () => {
    const r = executionQuality([240, 242, 250, 262, 270], 240, 12)!
    expect(r.repFadePct).toBeGreaterThan(8)
    expect(['verfehlt', 'leicht abgebaut']).toContain(r.verdict)
  })
  it('interval tolerance tighter than tempo', () => {
    const p = [258, 258, 258, 258]
    expect(executionQuality(p, 240, 12)!.timeInTargetPct).toBe(0)
    expect(executionQuality(p, 240, 20)!.timeInTargetPct).toBe(100)
  })
  it('empty → null', () => { expect(executionQuality([], 240, 12)).toBeNull() })
})

// ── T-148: sessionExecutionQuality ───────────────────────────────────────────

describe('sessionExecutionQuality', () => {
  const cls = (wt: WorkoutClassification['workoutType'], extra: Partial<WorkoutClassification> = {}): WorkoutClassification =>
    ({ workoutType: wt, strides: [], intervalBlocks: [], tempoBlocks: [], ...extra })
  it('intervals → result', () => {
    const c = cls('intervals', { intervalBlocks: Array(4).fill({ startSec: 0, durationSec: 180, avgPaceSec: 222, avgHr: 175 }) })
    const r = sessionExecutionQuality(c, 50)!
    expect(r.sessionType).toBe('intervals')
  })
  it('strides → null', () => { expect(sessionExecutionQuality(cls('strides'), 50)).toBeNull() })
  it('easy → null', () => { expect(sessionExecutionQuality(cls('easy'), 50)).toBeNull() })
  it('null vdot → null', () => {
    const c = cls('intervals', { intervalBlocks: [{ startSec: 0, durationSec: 180, avgPaceSec: 222 }] as unknown as WorkoutClassification['intervalBlocks'] })
    expect(sessionExecutionQuality(c, null)).toBeNull()
  })
})

// ── T-247: matchBlocksGeneric ──────────────────────────────────────────────────
// Golden-Faelle aus denselben Parity-Fixtures wie parity.test.ts (tests/fixtures/parity/,
// Python-Referenz streams.match_blocks_to_plan) — kein handgetipptes Streams-Fixture, damit
// die Erwartungswerte aus der Desktop-Referenz kommen statt geraten zu sein.
const PARITY_FIXTURE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/parity')

function loadFixture(name: string): { streams: ActivityStreams; vdot: number } {
  const raw = JSON.parse(readFileSync(resolve(PARITY_FIXTURE_DIR, name), 'utf-8'))
  return { streams: raw.input.streams, vdot: raw.input.vdot }
}

describe('matchBlocksGeneric', () => {
  it('Review-Fall (4x1000m @ I-Pace, real 4:11/4:18/4:19/4:25) → verfehlt, alle delta_sec > 0', () => {
    // Regressionsschutz T-247: gegen die vom Klassifikator geratene T-Pace sah dieselbe
    // Aktivitaet nach "leicht abgebaut" aus (siehe sessionExecutionQuality-Fixture-Wert),
    // gegen die tatsaechliche I-Pace-Vorgabe ist es korrekt "verfehlt".
    const { streams, vdot } = loadFixture('real_intervals_4x1000_plan.json')
    const cls = classifyWorkoutStructure(streams.time, streams.velocity_smooth, streams.heartrate, vdot, streams.distance)
    const iPace = Math.round(trainingPaces(vdot).I)
    const planned: WorkoutStrukturDaten = {
      kind: 'intervals', reps: 4, rep_m: 1000, rep_sec: null,
      target_pace_sec: iPace, zone: 'I', rest_sec: 90, wu_km: 3.0, cd_km: 2.0,
    }
    const match = matchBlocksGeneric(cls, planned, streams)
    expect(match).not.toBeNull()
    expect(match!.foundReps).toBe(4)
    expect(match!.plannedReps).toBe(4)
    expect(match!.matched).toBe(true)
    expect(match!.execution).not.toBeNull()
    expect(match!.execution!.verdict).toBe('verfehlt')
    expect(match!.reps).toHaveLength(4)
    for (const rep of match!.reps) expect(rep.deltaSec).toBeGreaterThan(0)
  })

  it('Tempo-Fall (2x10min @ T-Pace) → found_reps 2', () => {
    const { streams, vdot } = loadFixture('real_tempo_2x10min.json')
    const cls = classifyWorkoutStructure(streams.time, streams.velocity_smooth, streams.heartrate, vdot, streams.distance)
    const tPace = Math.round(trainingPaces(vdot).T)
    const planned: WorkoutStrukturDaten = {
      kind: 'tempo', reps: 2, rep_m: null, rep_sec: 600,
      target_pace_sec: tPace, zone: 'T', rest_sec: 180, wu_km: 2.0, cd_km: 2.0,
    }
    const match = matchBlocksGeneric(cls, planned, null)
    expect(match).not.toBeNull()
    expect(match!.foundReps).toBe(2)
    expect(match!.plannedReps).toBe(2)
    expect(match!.matched).toBe(true)
  })

  it('planned=null → null', () => {
    const { streams, vdot } = loadFixture('real_intervals_4x1000_plan.json')
    const cls = classifyWorkoutStructure(streams.time, streams.velocity_smooth, streams.heartrate, vdot, streams.distance)
    expect(matchBlocksGeneric(cls, null, streams)).toBeNull()
  })

  it('planned ohne reps/rep_m/rep_sec → null', () => {
    const { streams, vdot } = loadFixture('real_intervals_4x1000_plan.json')
    const cls = classifyWorkoutStructure(streams.time, streams.velocity_smooth, streams.heartrate, vdot, streams.distance)
    expect(matchBlocksGeneric(cls, { kind: 'longrun_ff' } as unknown as WorkoutStrukturDaten, streams)).toBeNull()
    expect(matchBlocksGeneric(cls, {} as unknown as WorkoutStrukturDaten, streams)).toBeNull()
  })

  // Mutations-Nachweis-Doku (nicht ausfuehrbar als Test, siehe Impl-Notiz): obere Toleranz
  // 0.8 <= r <= 1.2 auf 0.8 <= r <= 0.99 verengt -> foundReps 3 statt 4 (Review-Fall),
  // 1 statt 2 (Tempo-Fall) -- Tests oben bewachen die 1.2-Grenze tatsaechlich.
})

// ── T-148: dataQualityScore ───────────────────────────────────────────────────

describe('dataQualityScore', () => {
  const clean = (n = 1200): ActivityStreams => ({
    time: Array.from({ length: n }, (_, i) => i),
    heartrate: Array.from({ length: n }, (_, i) => 140 + (i % 20)),
    velocity_smooth: Array.from({ length: n }, (_, i) => 3.0 + 0.3 * ((Math.floor(i / 30)) % 3)),
    altitude: Array(n).fill(100), distance: Array.from({ length: n }, (_, i) => 3 * i),
  })
  it('clean → high score', () => {
    const r = dataQualityScore(clean())
    expect(r.score).toBeGreaterThanOrEqual(80)
    expect(r.reliability).toBe('zuverlässig')
    expect(r.flags).toEqual([])
  })
  it('frozen hr block flagged', () => {
    const s = clean(); for (let i = 200; i < 260; i++) s.heartrate![i] = 150
    expect(dataQualityScore(s).flags.some(f => /eingefroren/i.test(f))).toBe(true)
  })
  it('early hr artifact flagged', () => {
    const s = clean()
    for (let i = 0; i < 120; i++) s.heartrate![i] = 175
    for (let i = 120; i < s.heartrate!.length; i++) s.heartrate![i] = 140
    expect(dataQualityScore(s).flags.some(f => /artefakt|anlauf/i.test(f))).toBe(true)
  })
  it('missing hr penalised', () => {
    const s = clean(); s.heartrate = undefined
    const r = dataQualityScore(s); expect(r.hasHr).toBe(false); expect(r.score).toBeLessThan(100)
  })
  it('gps spike flagged', () => {
    const s = clean(); s.velocity_smooth[500] = 15
    expect(dataQualityScore(s).flags.some(f => /gps/i.test(f))).toBe(true)
  })

  // T-153 (b): velocity == 0 for ≥ DQ_FROZEN_S is normal standstill — must NOT flag as frozen
  it('velocity 60 s standstill (vel=0) → no Pace-frozen flag, score unaffected vs clean', () => {
    const base = clean()
    const s = clean()
    // inject 60 consecutive zeros into velocity (standstill at Ampel or Trinkpause)
    for (let i = 400; i < 460; i++) s.velocity_smooth![i] = 0
    const r = dataQualityScore(s)
    const baseScore = dataQualityScore(base).score
    expect(r.flags.some(f => /pace.*eingefroren|eingefroren.*pace/i.test(f))).toBe(false)
    expect(r.score).toBe(baseScore)
  })
  it('velocity 60 s constant 3.0 (not zero) → Pace-frozen flag (regression guard)', () => {
    const s = clean()
    for (let i = 400; i < 460; i++) s.velocity_smooth![i] = 3.0
    const r = dataQualityScore(s)
    expect(r.flags.some(f => /eingefroren/i.test(f))).toBe(true)
  })
  it('HR frozen at constant value (non-zero) still flagged — HR check unchanged', () => {
    const s = clean(); for (let i = 200; i < 260; i++) s.heartrate![i] = 145
    expect(dataQualityScore(s).flags.some(f => /hf.*eingefroren|eingefroren.*hf/i.test(f))).toBe(true)
  })
})

// ── T-144: injuryRisk helpers ─────────────────────────────────────────────────

function _act(daysAgo: number, suffer: number, id: number): StravaActivity {
  const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(8, 0, 0, 0)
  return {
    id, name: `a${id}`, type: 'Run', sport_type: 'Run',
    start_date: d.toISOString(), start_date_local: d.toISOString(),
    distance: 10000, moving_time: 3600, elapsed_time: 3600,
    total_elevation_gain: 0, suffer_score: suffer,
  } as unknown as StravaActivity
}

function _steady(loadPerDay: number, days: number): StravaActivity[] {
  const out: StravaActivity[] = []
  for (let d = 0; d < days; d++) out.push(_act(d, loadPerDay, d + 1))
  return out
}

// ── T-144: injuryRisk tests ───────────────────────────────────────────────────

describe('injuryRisk', () => {
  it('steady load → ACWR ~1, sweet', () => {
    const r = injuryRisk(_steady(50, 80))
    expect(r.enoughData).toBe(true)
    expect(r.acwr).not.toBeNull()
    expect(r.acwr!).toBeGreaterThanOrEqual(0.9)
    expect(r.acwr!).toBeLessThanOrEqual(1.15)
    expect(r.acwrZone).toBe('sweet')
  })

  it('acwr matches coupled EWMA formula (cross-app fidelity)', () => {
    const acts: StravaActivity[] = []
    for (let d = 0; d < 35; d++) acts.push(_act(d, 40 + d, d + 1))
    const series = dailyLoadSeries(acts)
    const ewma = (k: number) => series.reduce((v, load) => v * (1 - k) + load * k, 0)
    const expected = ewma(1 / 7) / ewma(1 / 28)
    const r = injuryRisk(acts)
    expect(Math.abs(r.acwr! - expected)).toBeLessThan(0.02)
  })

  it('acute spike → high risk', () => {
    const acts: StravaActivity[] = []
    for (let d = 7; d < 40; d++) acts.push(_act(d, 20, d + 1))
    for (let d = 0; d < 5; d++) acts.push(_act(d, 120, 100 + d))
    const r = injuryRisk(acts)
    expect(r.acwr!).toBeGreaterThan(1.5)
    expect(r.acwrZone).toBe('high')
    expect(r.riskLevel).toBe('high')
  })

  it('flat load → ramp safe green', () => {
    const r = injuryRisk(_steady(50, 90))
    expect(r.rampPerWeek).not.toBeNull()
    expect(r.rampPerWeek!).toBeLessThanOrEqual(5)
    expect(r.rampColor).toBe('#2ECC71')
  })

  it('steep recent build → ramp red', () => {
    const acts: StravaActivity[] = []
    for (let d = 8; d < 60; d++) acts.push(_act(d, 10, d + 1))
    for (let d = 0; d < 8; d++) acts.push(_act(d, 200, 100 + d))
    const r = injuryRisk(acts)
    expect(r.rampPerWeek!).toBeGreaterThan(8)
    expect(r.rampColor).toBe('#E74C3C')
  })

  it('< 28 days → insufficient', () => {
    const r = injuryRisk(_steady(50, 10))
    expect(r.enoughData).toBe(false)
    expect(r.riskLevel).toBe('insufficient')
  })

  it('empty → enoughData false, acwr null', () => {
    const r = injuryRisk([])
    expect(r.enoughData).toBe(false)
    expect(r.acwr).toBeNull()
  })

  // T-177: negative Ramp faelschlich gruen ("Aufbau im sicheren Bereich").
  // Steiler Lastabfall (90 Tage hohe Last, dann 8 Tage Stopp) -> Ramp deutlich
  // unter RAMP_DETRAIN (-3.0). Faithful port coach.py test_ramp_zone_detrain_regression_live_bug.
  it('steep drop (detrain) → ramp blue, combined verdict stays hint not caution/high', () => {
    const acts: StravaActivity[] = []
    for (let d = 8; d < 98; d++) acts.push(_act(d, 150, d + 1))
    // days 0..7: keine Aktivitaet -> Last 0 an diesen Tagen -> CTL faellt steil
    const r = injuryRisk(acts)
    expect(r.rampPerWeek).not.toBeNull()
    expect(r.rampPerWeek!).toBeLessThanOrEqual(-3.0)
    expect(r.rampColor).toBe('#3498DB')
    expect(r.rampLabel).not.toContain('Aufbau')
    expect(r.rampLabel).toContain('Detraining')
    // Punkt 4 im Ticket: sev-Mapping haelt #3498DB weiterhin bei 0 -> kombiniertes
    // Verdikt bleibt Hinweis, nicht caution/high, trotz stark negativer Ramp.
    expect(r.riskLevel).not.toBe('caution')
    expect(r.riskLevel).not.toBe('high')
  })
})

// ── T-177: rampZone grid (isolierter Branch, faithful port coach_load.py:_ramp_zone) ─

describe('rampZone', () => {
  it('detrain grid: <= -3.0 → blue, kein "Aufbau"-Wortlaut', () => {
    for (const ramp of [-9, -5, -3.0]) {
      const { color, label } = rampZone(ramp)
      expect(color).toBe('#3498DB')
      expect(label).not.toContain('Aufbau')
      expect(label).toContain('Detraining')
    }
  })

  it('safe grid: -2.9 .. 5.0 → green', () => {
    for (const ramp of [-2.9, 0, 3, 5.0]) {
      const { color, label } = rampZone(ramp)
      expect(color).toBe('#2ECC71')
      expect(label).toContain('sicheren Bereich')
    }
  })

  // T-177 Review-Nachtrag: Desktop nutzt f"{ramp:+.1f}" (Python) -> "+0.0" bei ramp===0.
  // v > 0 statt v >= 0 liefert dort "0.0" (fehlendes "+") -> Label nicht zeichengleich.
  it('zero and near-zero sign formatting matches Python f"{ramp:+.1f}" exactly', () => {
    // ramp = 0 -> Python "+0.0" (explizites Vorzeichen auch bei exakt Null)
    expect(rampZone(0).label).toContain('CTL +0.0/Woche')
    // ramp = -0.04 -> rundet auf -0.0, Python liefert "-0.0" (Vorzeichen bleibt erhalten,
    // kein zusaetzliches "+" davor). toFixed(1) liefert das Vorzeichen bereits selbst.
    expect(rampZone(-0.04).label).toContain('CTL -0.0/Woche')
  })

  it('caution grid: 5.1, 8.0 → yellow', () => {
    for (const ramp of [5.1, 8.0]) {
      expect(rampZone(ramp).color).toBe('#F1C40F')
    }
  })

  it('high grid: 8.1 → red', () => {
    expect(rampZone(8.1).color).toBe('#E74C3C')
  })

  it('null → neutral', () => {
    const { color, label } = rampZone(null)
    expect(color).toBe('#888888')
    expect(label).toBe('')
  })
})

// ── Helpers ──────────────────────────────────────────────────────────────────

let _idCounter = 1
function makeRun(opts: {
  id?: number
  date?: Date
  distanceKm?: number
  durationSec?: number
  avgHr?: number
  workoutType?: number
}): RunSummary {
  const distanceKm = opts.distanceKm ?? 10
  const durationSec = opts.durationSec ?? 3600
  return {
    id: opts.id ?? _idCounter++,
    name: 'Test run',
    date: opts.date ?? new Date(),
    distanceKm,
    durationSec,
    paceSec: distanceKm > 0 ? durationSec / distanceKm : 360,
    paceFmt: '6:00',
    avgHr: opts.avgHr,
    elevationM: 0,
  }
}

function weeksAgo(n: number): Date {
  return new Date(Date.now() - n * 7 * 24 * 3600 * 1000)
}

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 3600 * 1000)
}

// ── intensityDistribution ────────────────────────────────────────────────────

describe('intensityDistribution', () => {
  it('returns hasData=false for empty input', () => {
    const result = intensityDistribution([], 190, 50)
    expect(result.hasData).toBe(false)
    expect(result.skippedCount).toBe(0)
  })

  it('returns hasData=false for activities outside 12-week window', () => {
    const oldRun = makeRun({ date: weeksAgo(14), avgHr: 140, durationSec: 3600 })
    const result = intensityDistribution([oldRun], 190, 50)
    expect(result.hasData).toBe(false)
  })

  it('classifies Easy run (<70% HRR) into easy bucket', () => {
    // maxHr=190, restHr=50, hrr=140. Z1/Z2 = HRR < 70% → HR < 50+98=148
    // avgHr=130 → HRR pct = (130-50)/140*100 = 57.1% → Z1 → easy
    const run = makeRun({ date: weeksAgo(1), avgHr: 130, durationSec: 3600 })
    const result = intensityDistribution([run], 190, 50)
    expect(result.hasData).toBe(true)
    expect(result.totals.easyPct).toBeGreaterThan(90)
    expect(result.totals.greyPct).toBe(0)
    expect(result.totals.qualityPct).toBe(0)
  })

  it('classifies Grey Zone run (70–80% HRR) into grey bucket', () => {
    // avgHr=155: HRR pct = (155-50)/140*100 = 75% → Z3 → grey
    const run = makeRun({ date: weeksAgo(1), avgHr: 155, durationSec: 3600 })
    const result = intensityDistribution([run], 190, 50)
    expect(result.hasData).toBe(true)
    expect(result.totals.greyPct).toBeGreaterThan(90)
  })

  it('classifies Quality run (>=80% HRR) into quality bucket', () => {
    // avgHr=165: HRR pct = (165-50)/140*100 = 82.1% → Z4 → quality
    const run = makeRun({ date: weeksAgo(1), avgHr: 165, durationSec: 3600 })
    const result = intensityDistribution([run], 190, 50)
    expect(result.hasData).toBe(true)
    expect(result.totals.qualityPct).toBeGreaterThan(90)
  })

  it('emits grey zone warning when grey >= 30%', () => {
    // 2 easy runs 60min each + 1 grey run 60min + 1 quality 20min
    // grey total=60min, all total=200min → grey%=30%
    const runs = [
      makeRun({ date: weeksAgo(1), avgHr: 130, durationSec: 3600 }),
      makeRun({ date: weeksAgo(1), avgHr: 130, durationSec: 3600 }),
      makeRun({ date: weeksAgo(1), avgHr: 155, durationSec: 3600 }), // grey
      makeRun({ date: weeksAgo(1), avgHr: 165, durationSec: 1200 }), // quality 20min
    ]
    const result = intensityDistribution(runs, 190, 50)
    expect(result.hasData).toBe(true)
    expect(result.totals.greyPct).toBeCloseTo(30, 0)
    expect(result.warning).toBeTruthy()
    expect(result.warning).toContain('Graue Zone')
  })

  it('zone percentages sum to ~100', () => {
    const runs = [
      makeRun({ date: weeksAgo(1), avgHr: 130, durationSec: 3600 }),
      makeRun({ date: weeksAgo(1), avgHr: 155, durationSec: 1800 }),
      makeRun({ date: weeksAgo(1), avgHr: 165, durationSec: 1800 }),
    ]
    const result = intensityDistribution(runs, 190, 50)
    const total = (result.totals.easyPct ?? 0) + (result.totals.greyPct ?? 0) + (result.totals.qualityPct ?? 0)
    expect(total).toBeCloseTo(100, 0)
  })
})

// ── stagnationCheck ──────────────────────────────────────────────────────────

describe('stagnationCheck', () => {
  it('returns null when trendInfo is null', () => {
    expect(stagnationCheck([], null, 190, 50)).toBeNull()
  })

  it('returns { stagnating: false } when delta > threshold (0.3)', () => {
    const result = stagnationCheck([], { delta: 1.5, insufficientEffortRuns: false }, 190, 50)
    expect(result).not.toBeNull()
    expect(result!.stagnating).toBe(false)
  })

  it('returns stagnating=true and at least one cause when delta < threshold', () => {
    // Grey-zone heavy load so cause A fires
    const runs = [
      makeRun({ date: weeksAgo(1), avgHr: 155, durationSec: 3600 }),
      makeRun({ date: weeksAgo(2), avgHr: 155, durationSec: 3600 }),
      makeRun({ date: weeksAgo(3), avgHr: 155, durationSec: 3600 }),
    ]
    const result = stagnationCheck(runs, { delta: 0.1, insufficientEffortRuns: false }, 190, 50)
    expect(result!.stagnating).toBe(true)
    expect(result!.causes.length).toBeGreaterThanOrEqual(1)
    expect(result!.recommendation).toBeTruthy()
    // color: warn (#e6a817) or error (#dc3545) — must be one of those
    expect(['#e6a817', '#dc3545']).toContain(result!.color)
  })

  it('returns stagnating=true when delta is negative', () => {
    const result = stagnationCheck([], { delta: -0.5, insufficientEffortRuns: false }, 190, 50)
    expect(result!.stagnating).toBe(true)
  })

  it('detects volume spike cause (>20% increase last 3w vs prior 3w)', () => {
    // prior 3w: 30km/week average; recent 3w: 40km/week average → +33% spike
    // T-168: dates deliberately kept AWAY from the 21d/42d window boundaries —
    // stagnationCheck() computes its own Date.now() cutoffs independently from
    // this fixture, so a boundary-exact date (weeksAgo(3) / weeksAgo(6)) flips
    // sides on ms drift between fixture build and the function call. A >=2-day
    // margin absorbs any realistic drift (was flaky ~1/4 runs before this fix).
    const prior = [
      makeRun({ date: daysAgo(28), distanceKm: 30, durationSec: 10800 }),
      makeRun({ date: daysAgo(33), distanceKm: 30, durationSec: 10800 }),
      makeRun({ date: daysAgo(38), distanceKm: 30, durationSec: 10800 }),
    ]
    const recent = [
      makeRun({ date: daysAgo(7),  distanceKm: 40, durationSec: 14400 }),
      makeRun({ date: daysAgo(12), distanceKm: 40, durationSec: 14400 }),
      makeRun({ date: daysAgo(19), distanceKm: 40, durationSec: 14400 }),
    ]
    const result = stagnationCheck([...prior, ...recent], { delta: 0.0, insufficientEffortRuns: false }, 190, 50)
    expect(result!.stagnating).toBe(true)
    const volumeCause = result!.causes.find(c => c.label.includes('Volumen'))
    expect(volumeCause).toBeDefined()
  })

  it('returns fallback cause when no specific evidence is found', () => {
    // Empty run list → no cause evidence → fallback
    const result = stagnationCheck([], { delta: 0.0, insufficientEffortRuns: false }, 190, 50)
    expect(result!.stagnating).toBe(true)
    expect(result!.causes.length).toBeGreaterThanOrEqual(1)
  })

  // ── T-168: baseline floor, ACWR coherence-guard, %-display cap ──────────────

  it('T-168: below-baseline old volume → info cause "Wiedereinstieg nach Trainingspause", not a warning', () => {
    // oldKmWk = 2/3 ≈ 0.67 km/wk (< STAGNATION_VOL_MIN_BASELINE_KM_WK=15)
    const prior = [makeRun({ date: daysAgo(35), distanceKm: 2, durationSec: 900 })]
    const recent = [
      makeRun({ date: daysAgo(14), distanceKm: 20, durationSec: 7200 }),
      makeRun({ date: daysAgo(7),  distanceKm: 20, durationSec: 7200 }),
    ]
    const result = stagnationCheck([...prior, ...recent], { delta: 0.0, insufficientEffortRuns: false }, 190, 50)
    expect(result!.stagnating).toBe(true)
    const reentry = result!.causes.find(c => c.label === 'Wiedereinstieg nach Trainingspause')
    expect(reentry).toBeDefined()
    expect(reentry!.severity).toBe('info')
    expect(result!.causes.find(c => c.label === 'Volumen zu schnell gestiegen')).toBeUndefined()
  })

  it('T-168: acwrZone="underload" suppresses Cause B above baseline (no overload+underload contradiction)', () => {
    // oldKmWk = 60/3 = 20 km/wk (>= baseline), newKmWk = 90/3 = 30 km/wk → jump +50%
    const prior = [
      makeRun({ date: daysAgo(28), distanceKm: 20, durationSec: 7200 }),
      makeRun({ date: daysAgo(35), distanceKm: 20, durationSec: 7200 }),
      makeRun({ date: daysAgo(40), distanceKm: 20, durationSec: 7200 }),
    ]
    const recent = [
      makeRun({ date: daysAgo(7),  distanceKm: 30, durationSec: 10800 }),
      makeRun({ date: daysAgo(14), distanceKm: 30, durationSec: 10800 }),
      makeRun({ date: daysAgo(19), distanceKm: 30, durationSec: 10800 }),
    ]
    const result = stagnationCheck(
      [...prior, ...recent], { delta: 0.0, insufficientEffortRuns: false }, 190, 50, 8, 0.3, undefined, 'underload',
    )
    expect(result!.stagnating).toBe(true)
    expect(result!.causes.find(c => c.label.includes('Volumen'))).toBeUndefined()
    expect(result!.causes.find(c => c.label === 'Wiedereinstieg nach Trainingspause')).toBeUndefined()
  })

  it('T-168: without acwrZone (default), the same above-baseline jump still warns (pre-T-168 behaviour preserved)', () => {
    const prior = [
      makeRun({ date: daysAgo(28), distanceKm: 20, durationSec: 7200 }),
      makeRun({ date: daysAgo(35), distanceKm: 20, durationSec: 7200 }),
      makeRun({ date: daysAgo(40), distanceKm: 20, durationSec: 7200 }),
    ]
    const recent = [
      makeRun({ date: daysAgo(7),  distanceKm: 30, durationSec: 10800 }),
      makeRun({ date: daysAgo(14), distanceKm: 30, durationSec: 10800 }),
      makeRun({ date: daysAgo(19), distanceKm: 30, durationSec: 10800 }),
    ]
    const result = stagnationCheck([...prior, ...recent], { delta: 0.0, insufficientEffortRuns: false }, 190, 50)
    expect(result!.stagnating).toBe(true)
    expect(result!.causes.find(c => c.label === 'Volumen zu schnell gestiegen')).toBeDefined()
  })

  it('T-168: triple-digit percentage jump caps display at "> 100 %"', () => {
    // oldKmWk = 50/3 ≈ 16.67 km/wk (>= baseline); newKmWk = 150/3 = 50 km/wk → jump ≈ +200%
    const prior = [
      makeRun({ date: daysAgo(28), distanceKm: 17, durationSec: 6000 }),
      makeRun({ date: daysAgo(33), distanceKm: 17, durationSec: 6000 }),
      makeRun({ date: daysAgo(38), distanceKm: 16, durationSec: 6000 }),
    ]
    const recent = [
      makeRun({ date: daysAgo(7),  distanceKm: 50, durationSec: 18000 }),
      makeRun({ date: daysAgo(12), distanceKm: 50, durationSec: 18000 }),
      makeRun({ date: daysAgo(19), distanceKm: 50, durationSec: 18000 }),
    ]
    const result = stagnationCheck([...prior, ...recent], { delta: 0.0, insufficientEffortRuns: false }, 190, 50)
    expect(result!.stagnating).toBe(true)
    const volumeCause = result!.causes.find(c => c.label === 'Volumen zu schnell gestiegen')
    expect(volumeCause).toBeDefined()
    expect(volumeCause!.detail).toContain('> 100 %')
  })
})

// ── vdotAdherenceCheck ───────────────────────────────────────────────────────

describe('vdotAdherenceCheck', () => {
  it('returns null for empty activities', () => {
    expect(vdotAdherenceCheck([], 48, {})).toBeNull()
  })

  it('returns null when workSplits is null', () => {
    const run = makeRun({ date: weeksAgo(1), workoutType: 3, distanceKm: 10 })
    expect(vdotAdherenceCheck([run], 48, null)).toBeNull()
  })

  it('returns null when fewer than 3 quality sessions have splits', () => {
    const runs = [
      makeRun({ id: 100, date: weeksAgo(1), distanceKm: 10, workoutType: 3 }),
      makeRun({ id: 101, date: weeksAgo(2), distanceKm: 10, workoutType: 3 }),
    ]
    const result = vdotAdherenceCheck(runs, 48, { '100': [230], '101': [230] })
    expect(result).toBeNull()
  })

  it('detects beating status when >=60% sessions beat target by >5 s/km', () => {
    // VDOT 48: trainingPaces gives I-pace. Beat by 10 s/km = clearly beating
    const vdot = 48
    const paces = trainingPaces(vdot)
    const fastPace = paces.I - 10  // 10 s/km faster than I-pace
    const runs = [
      makeRun({ id: 200, date: weeksAgo(1), distanceKm: 10, workoutType: 3 }),
      makeRun({ id: 201, date: weeksAgo(2), distanceKm: 10, workoutType: 3 }),
      makeRun({ id: 202, date: weeksAgo(3), distanceKm: 10, workoutType: 3 }),
    ]
    const splits: Record<string, number[]> = {
      '200': [fastPace, fastPace],
      '201': [fastPace, fastPace],
      '202': [fastPace, fastPace],
    }
    const result = vdotAdherenceCheck(runs, vdot, splits)
    expect(result).not.toBeNull()
    expect(result!.status).toBe('beating')
    expect(result!.nSessions).toBe(3)
  })

  it('detects missing status when >=60% sessions miss target by >8 s/km', () => {
    // Use T-pace + 15 s/km so the pace is closer to T (slower zone) and delta = 15 > MISS_THRESHOLD(8)
    // For VDOT 48: T-pace ~229, I-pace ~216. Using tSec+15=244: distToT=15, distToI=28 → zone T, delta=15 > 8
    const vdot = 48
    const paces = trainingPaces(vdot)
    const slowPace = paces.T + 15  // 15 s/km slower than T-pace → misses MISS_THRESHOLD(8)
    const runs = [
      makeRun({ id: 300, date: weeksAgo(1), distanceKm: 10, workoutType: 3 }),
      makeRun({ id: 301, date: weeksAgo(2), distanceKm: 10, workoutType: 3 }),
      makeRun({ id: 302, date: weeksAgo(3), distanceKm: 10, workoutType: 3 }),
    ]
    const splits = { '300': [slowPace], '301': [slowPace], '302': [slowPace] }
    const result = vdotAdherenceCheck(runs, vdot, splits)
    expect(result!.status).toBe('missing')
  })

  it('returns on_target when deltas are within tolerance', () => {
    const vdot = 48
    const paces = trainingPaces(vdot)
    const runs = [
      makeRun({ id: 400, date: weeksAgo(1), distanceKm: 10, workoutType: 3 }),
      makeRun({ id: 401, date: weeksAgo(2), distanceKm: 10, workoutType: 3 }),
      makeRun({ id: 402, date: weeksAgo(3), distanceKm: 10, workoutType: 3 }),
    ]
    // within ±4 s/km of I-pace
    const splits = {
      '400': [paces.I + 2],
      '401': [paces.I - 2],
      '402': [paces.I + 1],
    }
    const result = vdotAdherenceCheck(runs, vdot, splits)
    expect(result!.status).toBe('on_target')
  })

  // T-219 Golden-Parität zu coach.vdot_adherence_check (Bisektion, T/I getrennt gewichtet).
  // Desktop-Referenz (python3 -c, siehe T-219_pwa_impl.md): 2 T-Sessions (Delta -6 s/km) +
  // 1 I-Session (Delta -12 s/km), current_vdot=48 → suggested_vdot=49.9, avg_delta_sec=-8.0,
  // status='beating'. Vor dem Fix lieferte die TS-Heuristik (avgDelta/5*0.5, gekappt bei 3)
  // einen anderen Wert, weil sie T/I nicht getrennt gewichtet über die echte Bisektion invertiert.
  it('T-219: suggestedVdot identisch zur Desktop-Bisektion (gemischte T/I-Sessions)', () => {
    const vdot = 48
    const paces = trainingPaces(vdot)
    const tPace = paces.T - 6   // bleibt näher an T als an I (Zonen-Mittelpunkt ~255.84)
    const iPace = paces.I - 12
    const runs = [
      makeRun({ id: 2001, date: weeksAgo(10), distanceKm: 8, workoutType: 3 }),
      makeRun({ id: 2002, date: weeksAgo(7), distanceKm: 8, workoutType: 3 }),
      makeRun({ id: 2003, date: weeksAgo(4), distanceKm: 6, workoutType: 3 }),
    ]
    const splits = {
      '2001': [tPace, tPace],
      '2002': [tPace, tPace],
      '2003': [iPace, iPace],
    }
    const result = vdotAdherenceCheck(runs, vdot, splits)
    expect(result).not.toBeNull()
    expect(result!.status).toBe('beating')
    expect(result!.avgDeltaSec).toBeCloseTo(-8.0, 1)
    expect(result!.beatRatio).toBeCloseTo(1.0, 2)
    expect(result!.suggestedVdot).toBeCloseTo(49.9, 1)
  })
})

// ── aggregateStrideTrend ─────────────────────────────────────────────────────

describe('aggregateStrideTrend', () => {
  it('returns empty array for no stride data', () => {
    expect(aggregateStrideTrend({}, [])).toHaveLength(0)
  })

  it('returns empty array when stride_count is 0', () => {
    const run = makeRun({ id: 500, date: weeksAgo(1) })
    expect(aggregateStrideTrend({ '500': { strideCount: 0, strides: [] } }, [run])).toHaveLength(0)
  })

  it('aggregates strides in the same week into one row', () => {
    // Deterministisch dieselbe ISO-Woche (Mo + Mi einer vergangenen Woche),
    // unabhängig vom heutigen Wochentag. now-1/now-2 würden sonst je nach
    // Wochentag die Wochengrenze straddeln (gotchas#test-zeitberechnungen, T-109).
    const monday = new Date()
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 14) // Montag vor 2 Wochen
    monday.setHours(12, 0, 0, 0)
    const d1 = new Date(monday)                               // Montag
    const d2 = new Date(monday); d2.setDate(d2.getDate() + 2) // Mittwoch (gleiche Woche)

    const run1 = makeRun({ id: 600, date: d1 })
    const run2 = makeRun({ id: 601, date: d2 })

    const strideData = {
      '600': { strideCount: 3, strides: [{ peakPaceSec: 210 }, { peakPaceSec: 215 }, { peakPaceSec: 220 }], avgPeakPaceSec: 215 },
      '601': { strideCount: 2, strides: [{ peakPaceSec: 205 }, { peakPaceSec: 210 }], avgPeakPaceSec: 208 },
    }
    const result = aggregateStrideTrend(strideData, [run1, run2])
    // Both in same week → 1 row
    expect(result).toHaveLength(1)
    expect(result[0].strideCount).toBe(5)       // 3+2
    expect(result[0].bestPeakPaceSec).toBe(205) // min(210,215,220,205,210)=205
    expect(result[0].sessionCount).toBe(2)
  })

  it('groups strides from different weeks into separate rows', () => {
    const run1 = makeRun({ id: 700, date: weeksAgo(2) })
    const run2 = makeRun({ id: 701, date: weeksAgo(1) })
    const strideData = {
      '700': { strideCount: 2, strides: [{ peakPaceSec: 200 }, { peakPaceSec: 205 }], avgPeakPaceSec: 203 },
      '701': { strideCount: 3, strides: [{ peakPaceSec: 195 }, { peakPaceSec: 198 }, { peakPaceSec: 202 }], avgPeakPaceSec: 198 },
    }
    const result = aggregateStrideTrend(strideData, [run1, run2])
    expect(result).toHaveLength(2)
    expect(result[0].strideCount).toBe(2) // older week
    expect(result[1].strideCount).toBe(3) // newer week
  })
})

// T-269 Golden-Parität — gespiegelt in tests/test_t269_intensity_lthr.py
// (test_t269_golden_parity_values_desktop_side). Werte nur gemeinsam ändern.
describe('T-269 Golden-Parität', () => {
  const day = 24 * 3600 * 1000
  const mk = (i: number, avgHr: number, min: number): RunSummary => ({
    id: i + 1, name: `Run ${i + 1}`, date: new Date(Date.now() - (i + 1) * day),
    distanceKm: 10, durationSec: min * 60, paceSec: 300, paceFmt: '5:00', avgHr, elevationM: 0,
  })
  const runs = [mk(0, 140, 60), mk(1, 152, 40), mk(2, 165, 40)]

  it('LTHR-Faktoren 0.85/0.95', () => {
    expect([LTHR_EASY_FRAC, LTHR_QUALITY_FRAC]).toEqual([0.85, 0.95])
  })
  it('intensityBounds', () => {
    const [e, q] = intensityBounds(190, 45, 171)
    expect(e).toBeCloseTo(145.35, 6); expect(q).toBeCloseTo(162.45, 6)
    expect(intensityBounds(190, 45)).toEqual([146.5, 161])
    expect(intensityBounds(190, 45, null)).toEqual([146.5, 161])
  })
  it('mit LTHR 179', () => {
    const t = intensityDistribution(runs, 190, 45, 12, 179).totals
    expect([t.easyPct, t.greyPct, t.qualityPct]).toEqual([71.4, 28.6, 0])
  })
  it('ohne LTHR (Karvonen, unverändert)', () => {
    const t = intensityDistribution(runs, 190, 45, 12).totals
    expect([t.easyPct, t.greyPct, t.qualityPct]).toEqual([42.9, 28.6, 28.6])
    const tn = intensityDistribution(runs, 190, 45, 12, null).totals
    expect([tn.easyPct, tn.greyPct, tn.qualityPct]).toEqual([42.9, 28.6, 28.6])
  })
  it('stagnationCheck reicht LTHR durch (152 bpm: Karvonen grau, LTHR 179 easy)', () => {
    const grey = [mk(0, 152, 60), mk(1, 152, 60), mk(2, 140, 60)]
    const trend = { delta: 0.0, insufficientEffortRuns: false }
    const old = stagnationCheck(grey, trend, 190, 45)!
    const neu = stagnationCheck(grey, trend, 190, 45, 8, 0.3, null, null, 179)!
    expect(old.causes.some(c => c.label === 'Zu viel Graue Zone')).toBe(true)
    expect(old.causes.find(c => c.label === 'Zu viel Graue Zone')!.detail).toContain('im Grau-Bereich')
    expect(neu.causes.some(c => c.label.includes('Graue Zone'))).toBe(false)
  })
})

// T-270 Golden-Parität — gespiegelt mit Python coach_activity.zone_minutes_from_hist.
// Werte nur gemeinsam ändern.
describe('T-270 durMin-Guard', () => {
  it('ungültige Dauer → null (Rückfall auf Ø-HF statt NaN)', () => {
    for (const d of [0, -1, NaN, Infinity]) expect(zoneMinutesFromHist({ '150': 60 }, 45, 145, 171, d)).toBeNull()
  })
})

describe('T-270 Golden-Parität', () => {
  const GOLDEN_HIST = { '125': 599.5, '149': 599.5, '170': 1200 }
  it('zoneMinutesFromHist mit LTHR 178', () => {
    const r = zoneMinutesFromHist(GOLDEN_HIST, 45, 145, 178, 40)!
    expect(r[0]).toBeCloseTo(19.9917, 4); expect(r[1]).toBeCloseTo(0, 4); expect(r[2]).toBeCloseTo(20.0083, 4)
  })
  it('zoneMinutesFromHist Karvonen', () => {
    const r = zoneMinutesFromHist(GOLDEN_HIST, 45, 145, null, 40)!
    expect(r[0]).toBeCloseTo(9.9958, 4); expect(r[1]).toBeCloseTo(9.9958, 4); expect(r[2]).toBeCloseTo(20.0083, 4)
  })
  it('leeres Histogramm → null', () => {
    expect(zoneMinutesFromHist({}, 45, 145, 171, 40)).toBeNull()
  })
  it('ungültige bpm-Schlüssel werden ignoriert', () => {
    expect(zoneMinutesFromHist({ abc: 60, '0': 60 }, 45, 145, 171, 40)).toBeNull()
  })

  const day = 24 * 3600 * 1000
  const mk = (i: number, avgHr: number, min: number): RunSummary => ({
    id: i + 1, name: `Run ${i + 1}`, date: new Date(Date.now() - (i + 1) * day),
    distanceKm: 10, durationSec: min * 60, paceSec: 300, paceFmt: '5:00', avgHr, elevationM: 0,
  })
  const runs = [mk(0, 155, 40), mk(1, 140, 60)]
  const ih = { '1': { hist: GOLDEN_HIST, durMin: 40 } }

  it('intensityDistribution nutzt Histogramm vor Ø-HF und zählt Abdeckung', () => {
    const r = intensityDistribution(runs, 190, 45, 12, 178, ih)
    expect(r.totals.easyMin).toBeCloseTo(80.0, 1)
    expect(r.totals.qualityMin).toBeCloseTo(20.0, 1)
    expect(r.totals.greyMin).toBe(0)
    expect(r.histCount).toBe(1)
    expect(r.totalCount).toBe(2)
  })
  it('ohne intensityHist unverändert (Ø-HF), histCount 0', () => {
    // Ø-HF 155 ≥ 0.85·178 = 151.3 → ganzer Lauf grau
    const r = intensityDistribution(runs, 190, 45, 12, 178)
    expect(r.totals.easyMin).toBe(60)
    expect(r.totals.greyMin).toBe(40)
    expect(r.histCount).toBe(0)
    expect(r.totalCount).toBe(2)
    const e = intensityDistribution(runs, 190, 45, 12, 178, {})
    expect(e.totals.greyMin).toBe(40)
  })
  it('stagnationCheck reicht intensityHist durch', () => {
    // 3×60 min Ø-HF 152 (Karvonen grau) — per Histogramm komplett easy → keine Grau-Ursache
    const grey = [mk(0, 152, 60), mk(1, 152, 60), mk(2, 152, 60)]
    const easyHist = { hist: { '125': 3600 }, durMin: 60 }
    const hist = { '1': easyHist, '2': easyHist, '3': easyHist }
    const trend = { delta: 0.0, insufficientEffortRuns: false }
    const old = stagnationCheck(grey, trend, 190, 45)!
    const neu = stagnationCheck(grey, trend, 190, 45, 8, 0.3, null, null, null, hist)!
    expect(old.causes.some(c => c.label === 'Zu viel Graue Zone')).toBe(true)
    expect(neu.causes.some(c => c.label === 'Zu viel Graue Zone')).toBe(false)
  })
})
