import { describe, it, expect } from 'vitest'
import { classifyWorkoutStructure, type WorkoutClassification } from './strava/classify'
import { matchBlocksToPlan } from './strava/planMatch'
import { testVdotAnchors, vdotAt } from './vdotAt'
import type { WorkoutStrukturDaten } from './plan'

const VDOT = 50   // erfunden
type Seg = [number, number]   // [Dauer s, Pace s/km]

function rng(seed: number) {
  let s = seed + 1
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}
const int = (r: () => number, a: number, b: number) => a + Math.floor(r() * (b - a + 1))

function stream(segs: Seg[], jitter = 0, r?: () => number) {
  const velocity: number[] = []
  for (const [dur, pace] of segs)
    for (let i = 0; i < dur; i++) velocity.push(1000 / pace + (r ? (r() * 2 - 1) * jitter : (i % 2) * 0.001))
  const distance = [0]
  for (let i = 1; i < velocity.length; i++) distance.push(distance[i - 1] + velocity[i])
  return { time: velocity.map((_, i) => i), velocity_smooth: velocity, distance }
}

function randomStream(r: () => number) {
  const segs: Seg[] = []
  const total = int(r, 1500, 3600)
  while (segs.reduce((a, s) => a + s[0], 0) < total) {
    const kind = r()
    if (kind < 0.25) {
      const pair: Seg[] = [[int(r, 10, 60), int(r, 200, 260)], [int(r, 30, 150), int(r, 320, 380)]]
      for (let k = int(r, 2, 6); k > 0; k--) segs.push(...pair)
    } else if (kind < 0.55) segs.push([int(r, 60, 600), int(r, 225, 275)])
    else if (kind < 0.75) segs.push([int(r, 600, 1700), int(r, 270, 295)])
    else segs.push([int(r, 120, 900), int(r, 310, 380)])
  }
  return stream(segs, [0.02, 0.15, 0.35][int(r, 0, 2)], r)
}

function overlaps(cls: WorkoutClassification): string[] {
  const blocks = [...cls.tempoBlocks, ...cls.intervalBlocks].sort((a, b) => a.startSec - b.startSec)
  const out: string[] = []
  blocks.slice(1).forEach((b, i) => {
    if (blocks[i].startSec + blocks[i].durationSec > b.startSec) out.push(`Block ${blocks[i].startSec}/${b.startSec}`)
  })
  for (const s of cls.strides) {
    const mid = s.startSec + s.durationSec / 2
    if (blocks.some(x => x.startSec <= mid && mid <= x.startSec + x.durationSec)) out.push(`Stride ${s.startSec}`)
  }
  return out
}

const classify = (st: ReturnType<typeof stream>, vdot: number | null = VDOT) =>
  classifyWorkoutStructure(st.time, st.velocity_smooth, undefined, vdot, st.distance)

const plan = {
  kind: 'intervals', reps: 4, rep_m: 1000, rep_sec: null, zone: 'I', target_pace_sec: 241, rest_sec: 120, wu_km: 2,
} as WorkoutStrukturDaten
const status = (st: ReturnType<typeof stream>) => matchBlocksToPlan(classify(st), plan, st, VDOT)?.ergebnisStatus

/** Lockerer Lauf, ab Sekunde 1000 fehlen gapS (moving: Strecke laeuft weiter, sonst Autopause). */
function withGap(gapS: number, moving: boolean) {
  const st = stream([[3000, 320]])
  if (!moving) return { ...st, time: st.time.map(t => (t <= 1000 ? t : t + gapS)) }
  const keep = (_: number, i: number) => !(i > 1000 && i < 1000 + gapS)
  return { time: st.time.filter(keep), velocity_smooth: st.velocity_smooth.filter(keep), distance: st.distance.filter(keep) }
}

describe('T-344 Fix-Runde', () => {
  it('Marathonblock wird um den Tempoblock gekuerzt', () => {
    const cls = classify(stream([[900, 340], [360, 257], [1500, 282], [600, 340]]))
    expect(overlaps(cls)).toEqual([])
    expect(cls.tempoBlocks.some(b => b.zone === 'M')).toBe(true)
  })

  it('Bloecke ueberlappen nie (zufaellige Streams)', () => {
    for (let seed = 0; seed < 400; seed++) {
      const r = rng(seed)
      const st = randomStream(r)
      const vdot = [VDOT, 45, 55, null][int(r, 0, 3)]
      expect(overlaps(classify(st, vdot)), `seed ${seed}`).toEqual([])
    }
  }, 60000)

  it.each([null, NaN])('fehlende Messwerte (%s) stuerzen nicht ab', missing => {
    const st = stream([[600, 320], [240, 240], [150, 340], [240, 240], [900, 320]])
    st.velocity_smooth = st.velocity_smooth.map((v, i) => (i % 7 === 0 || (i >= 1000 && i < 1100) ? missing as number : v))
    expect(status(st)).toBeTruthy()
  })

  it('Aufzeichnungsluecke beim Weiterlaufen ist unsicher, Autopause nicht', () => {
    expect(status(withGap(601, true))).toBe('unsicher')
    expect(status(withGap(201, true))).toBe('nicht_gelaufen')
    expect(status(withGap(901, false))).toBe('nicht_gelaufen')
  })

  it('Renn-Anker aus testRuns.race', () => {
    const anchors = testVdotAnchors({
      '2': { vdot: 49, date: '2026-09-01', applied: true, appliedVdot: 49 },
      race: { vdot: 50, date: '2026-09-01', applied: true, appliedVdot: 50 },
    })
    expect(vdotAt('2026-09-02', anchors, 46.5)).toBe(50)
  })
})
