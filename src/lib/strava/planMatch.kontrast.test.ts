// T-344: Plan-Abgleich verlangt Kontrast (Zwilling tests/test_t344_kontrast.py), synthetische Streams.
import { describe, expect, it } from 'vitest'
import { matchBlocksToPlan } from './planMatch'
import { classifyWorkoutStructure } from './classify'
import type { ActivityStreams } from './types'
import type { WorkoutStrukturDaten } from '../plan'

type Part = [number, number | null]   // Sekunden, Pace s/km (null = Stehen)

function streams(parts: Part[]): ActivityStreams {
  const time = [0], velocity_smooth = [0], distance = [0]
  for (const [dur, pace] of parts) {
    for (let k = 0; k < dur; k++) {
      const speed = pace === null ? 0 : (1000 / pace) * (1 + 0.02 * Math.sin(k * 1.7))
      time.push(time[time.length - 1] + 1)
      velocity_smooth.push(speed)
      distance.push(distance[distance.length - 1] + speed)
    }
  }
  return { time, velocity_smooth, distance } as ActivityStreams
}

function match(parts: Part[], planned: Record<string, unknown>) {
  const s = streams(parts)
  const cls = classifyWorkoutStructure(s.time, s.velocity_smooth, undefined, 50)
  return matchBlocksToPlan(cls, planned as unknown as WorkoutStrukturDaten, s, 50)!
}

const TEMPO = { kind: 'tempo', reps: 1, rep_sec: 1200, target_pace_sec: 257, zone: 'T', rest_sec: 90, wu_km: 2 }
const INT3 = { kind: 'intervals', reps: 3, rep_m: 1000, target_pace_sec: 241, zone: 'I', rest_sec: 90, wu_km: 2 }

describe('matchBlocksToPlan: Kontrast', () => {
  it('lockerer Lauf mit Strides ist kein Schwellenblock', () => {
    const parts: Part[] = [[1200, 299]]
    for (let n = 0; n < 8; n++) parts.push([25, 215], [75, 292])
    parts.push([600, 305])
    const res = match(parts, TEMPO)
    expect([res.foundReps, res.ergebnisStatus]).toEqual([0, 'andere_einheit'])
  })

  it('Schwellenbloecke sind keine Tausender', () => {
    const res = match([[600, 312], [600, 258], [180, 335], [600, 258], [300, 320]], INT3)
    expect([res.foundReps, res.ergebnisStatus]).toEqual([0, 'andere_einheit'])
  })

  it.each([[256, 90, 330], [241, 50, 345], [241, 60, null], [241, 90, 285]] as const)(
    'abgesetzte Intervalle bleiben gefunden (%i s/km, Pause %i s)', (pace, jogS, jog) => {
      const parts: Part[] = [[600, 310]]
      for (let n = 0; n < 3; n++) parts.push([pace, pace], [jogS, jog])
      parts.push([480, 315])
      expect(match(parts, INT3).ergebnisStatus).toBe('gefunden')
    })

  it.each([0.89, 0.9, 0.91, 0.92])('flotte Trabpause (%f des Wiederholungstempos) bleibt gefunden (T-353)', frac => {
    const parts: Part[] = [[600, 310]]
    for (let n = 0; n < 3; n++) parts.push([241, 241], [90, 241 / frac])
    parts[parts.length - 1] = [480, 315]
    const res = match(parts, INT3)
    expect([res.foundReps, res.ergebnisStatus]).toEqual([3, 'gefunden'])
    expect(res.reps.every(r => Math.abs(r.paceSec - 241) <= 4)).toBe(true)
  })

  it('zwei lange Bloecke mit flotter Pause sind keine Tausender (T-353)', () => {
    const res = match([[600, 310], [600, 250], [180, 278], [600, 250], [300, 320]], INT3)
    expect(res.ergebnisStatus).not.toBe('gefunden')
  })

  it.each([
    [[[600, 310], [1500, 257], [480, 315]]],
    [[[600, 310], [1200, 272], [480, 315]]],
    [[[60, 300], [1200, 257], [60, 300]]],
  ] as [Part[]][])('Einzelblock bleibt gefunden %#', parts => {
    expect(match(parts, TEMPO).ergebnisStatus).toBe('gefunden')
  })

  it('Einzelblock ohne Vorsprung zum Restlauf zaehlt nicht', () => {
    expect(match([[900, 299], [1200, 292], [600, 300]], TEMPO).foundReps).toBe(0)
  })
})

// Durchgelaufene Serie (D-040: Uebererfuellung ist kein "Ziel verfehlt")
describe('matchBlocksToPlan: durchgelaufene Serie', () => {
  const TEMPO2 = { ...TEMPO, reps: 2, rep_sec: 600 }

  it.each([
    [TEMPO2, 1200, 257],
    [TEMPO2, 1500, 257],
    [{ ...TEMPO2, rest_sec: null }, 1200, 257],
    [INT3, 723, 241],
  ] as [typeof TEMPO2 | typeof INT3, number, number][])('ist gefunden %#', (planned, blockS, pace) => {
    const res = match([[600, 310], [blockS, pace], [480, 315]], planned)
    expect([res.ergebnisStatus, res.foundReps]).toEqual(['gefunden', planned.reps])
    const segs = res.segments!
    expect(segs.length).toBe(planned.reps)
    segs.slice(1).forEach((s, i) => expect(segs[i].endSec).toBeLessThanOrEqual(s.startSec))
  })

  it.each([
    [[[600, 310], [1800, 257], [480, 315]], TEMPO2],
    [[[600, 310], [1560, 257], [480, 315]], { ...TEMPO2, rest_sec: null }],
    [[[2400, 257]], TEMPO2],
    [[[600, 310], [900, 257], [480, 315]], TEMPO2],
  ] as [Part[], typeof TEMPO2][])('zu langer oder zu kurzer Abschnitt zaehlt nicht %#', (parts, planned) => {
    expect(match(parts, planned).ergebnisStatus).not.toBe('gefunden')
  })

  it.each([[1800, 320], [1800, 340], [2400, 320], [2400, 340]])(
    'Fenster quer ueber den Blockrand sind kein Treffer (%i s, Einlaufen %i s/km)', (blockS, easy) => {
      const res = match([[600, easy], [blockS, 257], [480, easy]], TEMPO2)
      expect(res.foundReps).toBe(0)
      expect(res.ergebnisStatus).not.toBe('gefunden')
    })
})
