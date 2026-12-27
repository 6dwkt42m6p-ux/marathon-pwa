// T-307: Unit-Tests des Plan-first-Zwillings (planMatch.ts). Erwartungswerte aus der Python-Referenz
// (streams_plan_match.find_planned_segments, gleiche synthetische Streams, VDOT 49.4); die
// Cross-Plattform-Gleichheit auf realen Streams sichert parity.test.ts (Stream-Fixtures).
import { describe, it, expect } from 'vitest'
import {
  findPlannedSegments, matchBlocksToPlan, planMatchStatusText, planMatchHeaderSuffix, repUnit,
  PLAN_KIND_HEADER_LABELS, type PlanMatchResult,
} from './planMatch'
import type { ActivityStreams } from './types'
import type { WorkoutStrukturDaten } from '../plan'
import { pyRound } from '../pyRound'

const VDOT = 49.4

/** Phasen (Dauer s, Pace s/km | null = Stehen) -> 1-Hz-Streams, gerundet wie der Python-Builder. */
function build(phases: [number, number | null][], hr = 150): ActivityStreams {
  const time: number[] = [], distance: number[] = [], vel: number[] = [], heartrate: number[] = []
  let acc = 0, x = 0
  for (const [dur, pace] of phases) {
    const sp = pace === null ? 0 : 1000 / pace
    for (let k = 0; k < Math.floor(dur); k++) {
      time.push(x); distance.push(pyRound(acc, 1)); vel.push(pyRound(sp, 3)); heartrate.push(hr)
      x += 1; acc += sp
    }
  }
  return { time, distance, velocity_smooth: vel, heartrate }
}

function plan(p: Partial<WorkoutStrukturDaten>): WorkoutStrukturDaten {
  return {
    kind: 'tempo', reps: 1, rep_m: null, rep_sec: null, target_pace_sec: 259, zone: 'T',
    rest_sec: null, wu_km: 2, cd_km: 0, ...p,
  }
}

describe('findPlannedSegments (Python-Referenzwerte)', () => {
  it('Easy-Lauf gegen MP-Finish: Fund-Schwelle durch E_high gedeckelt -> missed', () => {
    const r = findPlannedSegments(build([[3100, 310]]),
      plan({ kind: 'longrun_ff', rep_m: 4000, target_pace_sec: 276, zone: 'M' }), VDOT)!
    expect(r.status).toBe('missed')
    expect(r.fastestPaceSec).toBe(310)
    expect(r.label).toBe('0×~4,0 km · nicht gefunden · schnellstes Fenster 5:10 vs. 4:36 Soll (+34 s)')
  })

  it('MP-Finish darf 20 % vor wu_km beginnen', () => {
    const r = findPlannedSegments(build([[8.5 * 330, 330], [3 * 276, 276], [1.5 * 330, 330]]),
      plan({ kind: 'longrun_ff', rep_m: 3000, target_pace_sec: 276, zone: 'M', wu_km: 10 }), VDOT)!
    expect(r.status).toBe('found')
    expect([r.segments[0].startKm, r.segments[0].endKm]).toEqual([8.5, 11.5])
    expect(r.label).toBe('1×~3,0 km · Ø 4:36 vs. 4:36 Soll (+0 s)')
  })

  it('Tempo 2x10 min, nur einer gelaufen: partial, matched (>= 50 %), verfehltes Fenster', () => {
    const s = build([[600, 330], [600, 259], [180, 340], [900, 330]])
    const p = plan({ reps: 2, rep_sec: 600, rest_sec: 90 })
    const r = findPlannedSegments(s, p, VDOT)!
    expect([r.status, r.matched, r.foundReps]).toEqual(['partial', true, 1])
    expect(r.segments.map(x => [x.paceSec, x.found])).toEqual([[259, true], [330, false]])
    expect(r.label).toBe('1×10 min · Ø 4:19 vs. 4:19 Soll (+0 s)')
    // ohne VDOT: Anker aus der Soll-Pace invertiert -> gleiches Ergebnis
    expect(findPlannedSegments(s, p, null)!.label).toBe(r.label)
  })

  it('4x1000 mit 90-s-Stehpausen: Stehpause trennt Reps, GPS-kurze Reps zaehlen ab 90 %', () => {
    const ph: [number, number | null][] = [[600, 330]]
    for (let k = 0; k < 4; k++) ph.push([240, 240], [90, null])
    ph.push([600, 330])
    const r = findPlannedSegments(build(ph),
      plan({ kind: 'intervals', reps: 4, rep_m: 1000, target_pace_sec: 241, zone: 'I', rest_sec: 90 }), VDOT)!
    expect(r.status).toBe('found')
    expect(r.execution?.verdict).toBe('sauber')
    expect(r.label).toBe('4×~1,0 km · Ø 4:00 vs. 4:01 Soll (-1 s)')
    expect(r.segments.map(x => [x.startKm, x.paceSec, x.elapsedSec]))
      .toEqual([[1.91, 240, 217], [2.92, 240, 216], [3.92, 240, 216], [4.92, 240, 216]])
    const ends = r.segments.map(x => x.endSec)
    r.segments.slice(1).forEach((x, i) => expect(x.startSec).toBeGreaterThanOrEqual(ends[i]))
  })

  it('None-Faelle: ohne Plan, nicht unterstuetzte Art, unbrauchbare Streams', () => {
    const s = build([[600, 300]])
    expect(findPlannedSegments(s, null, VDOT)).toBeNull()
    expect(findPlannedSegments(s, plan({ kind: 'fartlek' as WorkoutStrukturDaten['kind'], rep_sec: 60 }), VDOT)).toBeNull()
    expect(findPlannedSegments({ time: [0], velocity_smooth: [3] }, plan({ rep_sec: 60 }), VDOT)).toBeNull()
    expect(findPlannedSegments(s, plan({ kind: 'longrun_ff', rep_sec: 600 }), VDOT)).toBeNull()
  })
})

describe('matchBlocksToPlan (Fassade)', () => {
  const p = plan({ kind: 'intervals', reps: 4, rep_m: 1000, target_pace_sec: 241, zone: 'I', rest_sec: 90 })
  const generic = {
    matched: false, plannedReps: 4, foundReps: 0, reps: [], targetPaceSec: 241, zone: 'I',
    execution: null, label: '0×~1,0 km', status: 'missed', segments: [], source: 'generic', ergebnisStatus: 'unsicher',
  }

  it('ohne Plan -> null', () => {
    expect(matchBlocksToPlan(null, null, build([[600, 300]]), VDOT)).toBeNull()
  })

  it('ohne Streams bzw. bei nicht unterstuetzter Art -> generisch mit status/segments/source', () => {
    expect(matchBlocksToPlan(null, p, null, VDOT)).toEqual(generic)
    expect(matchBlocksToPlan(null, { ...p, kind: 'fartlek' as WorkoutStrukturDaten['kind'] },
      build([[600, 300]]), VDOT)).toEqual(generic)
  })

  it('mit Streams -> Plan-Pfad', () => {
    expect(matchBlocksToPlan(null, p, build([[3000, 300]]), VDOT)?.source).toBe('plan')
  })
})

describe('Anzeige-Texte (Desktop T-306)', () => {
  const base = { matched: false, reps: [], execution: null, zone: 'M' as const, source: 'plan' as const }
  const ff = plan({ kind: 'longrun_ff', rep_m: 9000, target_pace_sec: 276, zone: 'M', wu_km: 16 })

  it('Header-Labels je Art', () => {
    expect(PLAN_KIND_HEADER_LABELS.longrun_ff).toBe('🏁 MP-Finish')
    expect(PLAN_KIND_HEADER_LABELS.strides).toBe('⚡ Strides')
    expect(PLAN_KIND_HEADER_LABELS.test).toBe('🎯 Test')
  })

  it('repUnit', () => {
    expect(repUnit(ff)).toBe('9-km')
    expect(repUnit(plan({ rep_m: 1500 }))).toBe('1,5-km')
    expect(repUnit(plan({ rep_m: 100 }))).toBe('100-m')
    expect(repUnit(plan({ rep_sec: 1200 }))).toBe('20-min')
    expect(repUnit(plan({ rep_m: NaN, rep_sec: null }))).toBe('geplanten')
  })

  it('missed mit schnellstem Fenster bzw. ohne Fenster', () => {
    const m = { ...base, plannedReps: 1, foundReps: 0, targetPaceSec: 276, label: '', status: 'missed',
      segments: [], fastestPaceSec: 302 } as PlanMatchResult
    expect(planMatchStatusText(m, ff))
      .toBe('Geplanter 9-km-Block nicht gefunden – schnellstes 9-km-Fenster 5:02/km (Soll 4:36/km)')
    expect(planMatchStatusText({ ...m, fastestPaceSec: null }, ff))
      .toBe('Geplanter 9-km-Block nicht gefunden – kein 9-km-Fenster im Lauf (Soll 4:36/km)')
    const st = plan({ kind: 'strides', reps: 6, rep_m: 100, target_pace_sec: 229, zone: 'R' })
    expect(planMatchStatusText({ ...m, plannedReps: 6, fastestPaceSec: 280 }, st))
      .toBe('Keiner der 6 geplanten 100-m-Blöcke gefunden – schnellstes 100-m-Fenster 4:40/km (Soll 3:49/km)')
    expect(planMatchHeaderSuffix(m)).toBe('nicht gefunden')
  })

  it('partial nennt das schnellste verfehlte Fenster; found ohne Text', () => {
    const seg = (paceSec: number, found: boolean) => ({ startSec: 0, endSec: 1, startKm: 0, endKm: 1,
      distanceM: 1000, durationSec: paceSec, elapsedSec: paceSec, paceSec, deltaSec: 0, avgHr: null, found })
    const iv = plan({ kind: 'intervals', reps: 4, rep_m: 1000, target_pace_sec: 242, zone: 'I' })
    const m = { ...base, plannedReps: 4, foundReps: 3, targetPaceSec: 242, label: '3×~1,0 km · Ø …',
      status: 'partial', segments: [seg(240, true), seg(241, true), seg(275, false), seg(243, true)] } as PlanMatchResult
    expect(planMatchStatusText(m, iv))
      .toBe('Nur 3 von 4 geplanten 1-km-Blöcken gefunden – schnellstes verfehltes 1-km-Fenster 4:35/km (Soll 4:02/km)')
    expect(planMatchHeaderSuffix(m)).toBe('3/4 gefunden')
    const f = { ...m, status: 'found', foundReps: 4 } as PlanMatchResult
    expect(planMatchStatusText(f, iv)).toBeNull()
    expect(planMatchHeaderSuffix(f)).toBe('3×~1,0 km')
  })
})
