// T-308: Unit-Tests der generischen Erkennung (Zwilling streams_classify.classify_workout_structure).
// Erwartungswerte wie tests/test_t308_generic_fallback.py (gleiche synthetische Streams, VDOT 49.4);
// Gleichheit auf realen Streams sichert parity.test.ts.
import { describe, it, expect } from 'vitest'
import { classifyWorkoutStructure, intervalSeries, slowRunS } from './classify'
import { trainingPaces } from '../vdot'

const VDOT = 49.4
const P = trainingPaces(VDOT)
const E_HIGH = 1000 / P['E_high']
const v = (pace: number) => 1000 / pace
const EASY = v(P['E_low'] - 20)
const JOG = 2.5
const T_SPEED = v(P['T'])
const I_SPEED = v(P['I'])

/** (speed, dauer)-Segmente -> 1-Hz-Streams; optional lineare Rampe zwischen Segmenten. */
function synth(segments: [number, number][], rampS = 0) {
  const t: number[] = [], vel: number[] = [], dist: number[] = [], hr: number[] = []
  let tt = 0, d = 0
  let prev: number | null = null
  for (const [speed, dur] of segments) {
    if (rampS && prev !== null && prev !== speed) {
      for (let k = 1; k <= rampS; k++) {
        const s = prev + (speed - prev) * k / (rampS + 1)
        t.push(tt); vel.push(s); dist.push(d); hr.push(150); tt += 1; d += s
      }
    }
    for (let k = 0; k < dur; k++) { t.push(tt); vel.push(speed); dist.push(d); hr.push(150); tt += 1; d += speed }
    prev = speed
  }
  return classifyWorkoutStructure(t, vel, hr, VDOT, dist)
}

const blocks = (c: ReturnType<typeof synth>) => [...c.tempoBlocks, ...c.intervalBlocks]
const wavy = (reps = 10): [number, number][] =>
  Array.from({ length: reps }, () => [[EASY * 1.05, 60], [EASY * 0.85, 60]] as [number, number][]).flat()

describe('Merge ueber die echte Langsam-Phase (T-308)', () => {
  it.each([5, 10])('Ampel %i s im Tempo -> 1 Block', stop => {
    const c = synth([[EASY, 600], [T_SPEED, 600], [0, stop], [T_SPEED, 600], [EASY, 600]], 5)
    expect(blocks(c)).toHaveLength(1)
    expect(c.workoutType).toBe('tempo')
    expect(c.tempoBlocks[0].durationSec).toBeGreaterThan(1150)
  })
  it.each([30, 45, 60, 90])('Trabpause %i s trennt Wiederholungen (T-165)', pause => {
    expect(blocks(synth([[EASY, 600], [I_SPEED, 120], [JOG, pause], [I_SPEED, 120], [EASY, 600]]))).toHaveLength(2)
  })
  it('Grenze auf der gemessenen Pause: 24 s verbinden, 27 s trennen', () => {
    expect(blocks(synth([[EASY, 600], [T_SPEED, 400], [JOG, 24], [T_SPEED, 400], [EASY, 600]]))).toHaveLength(1)
    expect(blocks(synth([[EASY, 600], [T_SPEED, 400], [JOG, 27], [T_SPEED, 400], [EASY, 600]]))).toHaveLength(2)
  })
  it('Delle unter Austrittsschwelle, aber > 90 % Blocktempo -> 1 Block', () => {
    expect(blocks(synth([[EASY, 600], [T_SPEED, 500], [E_HIGH * 1.04, 40], [T_SPEED, 500], [EASY, 600]]))).toHaveLength(1)
  })
  it('kurzer Antritt ueberbrueckt gleichmaessiges Einlaufen nicht', () => {
    const c = synth([[EASY, 30], [E_HIGH * 1.3, 10], [E_HIGH * 1.01, 560], [I_SPEED, 2400], [EASY, 300]], 2)
    const b = blocks(c)
    expect(b).toHaveLength(1)
    expect(b[0].startSec).toBeGreaterThanOrEqual(540)
  })
})

describe('Intervall-Serie (T-308)', () => {
  it('5 x 1000 mit Trab -> intervals', () => {
    const segs: [number, number][] = [[EASY, 900]]
    for (let i = 0; i < 5; i++) { segs.push([I_SPEED, 245]); if (i < 4) segs.push([JOG, 90]) }
    segs.push([EASY, 600])
    const c = synth(segs)
    expect(c.workoutType).toBe('intervals')
    expect(c.intervalBlocks).toHaveLength(5)
    expect(c.tempoBlocks).toHaveLength(0)
    expect(c.intervalBlocks.every(b => !('paceDeviation' in b))).toBe(true)
  })
  it('Serie und spaeterer 2-min-Block chronologisch in intervalBlocks', () => {
    const segs: [number, number][] = [[EASY, 900]]
    for (let i = 0; i < 4; i++) { segs.push([I_SPEED, 245]); if (i < 3) segs.push([JOG, 90]) }
    segs.push([EASY, 400], [I_SPEED, 120], [EASY, 600])
    const starts = synth(segs).intervalBlocks.map(b => b.startSec)
    expect(starts).toHaveLength(5)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
  })
  it('2 x 10 min bleibt tempo; 3 x 10 min mit 2 min Trab bleibt tempo', () => {
    expect(synth([[EASY, 900], [T_SPEED, 600], [JOG, 120], [T_SPEED, 600], [EASY, 600]]).workoutType).toBe('tempo')
    const c = synth([[EASY, 900], [T_SPEED, 600], [JOG, 120], [T_SPEED, 600], [JOG, 120], [T_SPEED, 600], [EASY, 600]])
    expect(c.workoutType).toBe('tempo')
    expect(c.tempoBlocks).toHaveLength(3)
  })
  it('intervalSeries-Regeln wie Python (echte Pausen)', () => {
    const tb = (startSec: number, durationSec: number) => ({ startSec, durationSec })
    const tb3 = [tb(0, 240), tb(400, 240), tb(800, 240)]
    expect(intervalSeries(tb3, [0, 60, 60])).toEqual([[0, 1, 2]])
    expect(intervalSeries(tb3, [0, 59, 60])).toEqual([])
    expect(intervalSeries(tb3.slice(0, 2), [0, 90])).toEqual([])
    expect(intervalSeries([tb(0, 240), tb(400, 240), tb(800, 361), tb(1300, 361)], [0, 90, 90, 90])).toEqual([])
    expect(intervalSeries([tb(0, 240), tb(400, 360), tb(900, 360)], [0, 90, 90])).toEqual([[0, 1, 2]])
    expect(intervalSeries([tb(0, 900), tb(1000, 240), tb(1400, 240), tb(1800, 240)], [0, 90, 90, 90])).toEqual([[1, 2, 3]])
    const six = Array.from({ length: 6 }, (_, i) => tb(i * 400, 240))
    expect(intervalSeries(six, [0, 90, 90, 10, 90, 90])).toEqual([[0, 1, 2], [3, 4, 5]])
    expect(intervalSeries([], [])).toEqual([])
  })
  const reps = (speed: number, dur: number, rest: number, n: number): [number, number][] => {
    const segs: [number, number][] = [[EASY, 900]]
    for (let i = 0; i < n; i++) { segs.push([speed, dur]); if (i < n - 1) segs.push([JOG, rest]) }
    segs.push([EASY, 600])
    return segs
  }
  it.each([[480, 120, 3], [300, 60, 4], [300, 90, 4], [1200, 120, 2]])(
    'T-Wiederholungen %i s / %i s x %i bleiben tempo', (dur, rest, n) => {
      const c = synth(reps(T_SPEED, dur, rest, n), 3)
      expect(c.workoutType).toBe('tempo')
      expect(c.tempoBlocks).toHaveLength(n)
      expect(c.intervalBlocks).toHaveLength(0)
    })
  it('6 x 1000 @I -> intervals', () => {
    const c = synth(reps(I_SPEED, Math.round(P['I']), 90, 6), 3)
    expect(c.workoutType).toBe('intervals')
    expect(c.intervalBlocks).toHaveLength(6)
  })
  it('10 x 400 @I -> intervals', () => {
    const c = synth(reps(I_SPEED, Math.round(P['I'] * 0.4), 60, 10), 3)
    expect(c.workoutType).toBe('intervals')
    expect(c.intervalBlocks).toHaveLength(10)
  })
  it('Pause 50 s bei 240-s-Reps: echte Pause < 1/4 -> keine Serie', () => {
    const c = synth(reps(I_SPEED, 240, 50, 4), 3)
    expect(c.workoutType).toBe('tempo')
    expect(c.tempoBlocks).toHaveLength(4)
  })
})

describe('Stride-Gate Zone I (T-308)', () => {
  it('kurzer Antritt nur Zone T ist kein Stride', () => {
    const c = synth([...wavy(), [E_HIGH * 1.18, 35], ...wavy()])
    expect(c.strides).toHaveLength(0)
    expect(c.workoutType).toBe('easy')
  })
  it('ohne Plan zaehlt erst eine Serie ab 3 (T-344)', () => {
    expect(synth([...wavy(), [E_HIGH * 1.21, 35], ...wavy()]).strides).toHaveLength(0)
    const c = synth([...wavy(), [E_HIGH * 1.21, 30], [EASY, 60], [E_HIGH * 1.21, 30], [EASY, 60],
      [E_HIGH * 1.21, 30], [EASY, 60], ...wavy()])
    expect(c.strides).toHaveLength(3)
    expect(c.workoutType).toBe('strides')
  })
  it.each([12, 15, 20])('6 x %i s @R -> 6 Strides (Rohspitze als Serie)', dur => {
    const segs: [number, number][] = [[EASY, 600]]
    for (let i = 0; i < 6; i++) segs.push([v(P['R']), dur], [EASY, 60])
    segs.push([EASY, 300])
    const c = synth(segs, 2)
    expect(c.workoutType).toBe('strides')
    expect(c.strides).toHaveLength(6)
  })
  it('einzelner / doppelter kurzer Ausschlag @R ist kein Stride', () => {
    expect(synth([...wavy(), [v(P['R']), 12], ...wavy()], 2).strides).toHaveLength(0)
    expect(synth([...wavy(), [v(P['R']), 12], [EASY, 40], [v(P['R']), 12], ...wavy()], 2).strides).toHaveLength(0)
  })
  it('6 x 12 s nur knapp ueber dem Umfeld -> kein Stride (T-344: 1,17 x Median)', () => {
    const segs: [number, number][] = [...wavy(5)]
    for (let i = 0; i < 6; i++) segs.push([EASY * 1.14, 12], [EASY, 60])
    expect(synth([...segs, ...wavy(5)], 2).strides).toHaveLength(0)
  })
  it('1-s-GPS-Spitzen ohne tragendes Tempo sind keine Strides', () => {
    const segs: [number, number][] = [...wavy(5)]
    for (let i = 0; i < 6; i++) segs.push([EASY, 10], [E_HIGH * 1.4, 1], [EASY, 70])
    expect(synth([...segs, ...wavy(5)]).strides).toHaveLength(0)
  })
  it('echte Strides (R) bleiben 6', () => {
    const segs: [number, number][] = [[EASY, 600]]
    for (let i = 0; i < 6; i++) segs.push([v(P['R']), 25], [EASY, 60])
    segs.push([EASY, 300])
    const c = synth(segs)
    expect(c.workoutType).toBe('strides')
    expect(c.strides).toHaveLength(6)
  })
})

describe('slowRunS (Zwilling _slow_run_s)', () => {
  it('Spikes <= 5 s unterbrechen die Phase nicht', () => {
    const time = Array.from({ length: 40 }, (_, i) => i)
    const vel = time.map(i => (i >= 10 && i < 30 && i !== 20 ? 1 : 4))
    expect(slowRunS(time, vel, 0, 39, 3)).toBe(20)
  })
})
