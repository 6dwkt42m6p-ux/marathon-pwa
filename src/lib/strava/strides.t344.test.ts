import { describe, it, expect } from 'vitest'
import { findStrides } from './strides'
import { planMatchResultText, planMatchHeaderSuffix, planMatchStatusText, type PlanMatchResult, type ErgebnisStatus } from './planMatch'
import type { WorkoutStrukturDaten } from '../plan'

const planned = { kind: 'intervals', reps: 4, rep_m: 1000, rep_sec: null, zone: 'I', target_pace_sec: 241 } as WorkoutStrukturDaten
const match = (ergebnisStatus: ErgebnisStatus) => ({
  status: 'missed', ergebnisStatus, plannedReps: 4, foundReps: 0, targetPaceSec: 241, fastestPaceSec: 300, segments: [],
}) as unknown as PlanMatchResult

describe('T-344 Ergebnis-Status', () => {
  it.each(['unsicher', 'andere_einheit'] as const)('%s behauptet nie, etwas sei nicht gefunden/gelaufen', s => {
    const text = planMatchStatusText(match(s), planned)!
    expect(text).toBe(planMatchResultText(match(s)))
    expect(text).not.toMatch(/nicht (gefunden|gelaufen|erreicht)/i)
    expect(planMatchHeaderSuffix(match(s))).toBe(s === 'unsicher' ? 'unsicher' : 'andere Einheit')
  })

  it('nicht_gelaufen: Header und Text wie Desktop', () => {
    expect(planMatchHeaderSuffix(match('nicht_gelaufen'))).toBe('nicht gelaufen')
    expect(planMatchResultText(match('nicht_gelaufen')))
      .toBe('Nicht gelaufen: Das Zieltempo 4:01/km wurde im Lauf nicht erreicht.')
  })
})

describe('T-344 findStrides', () => {
  it('leere Eingabe und plannedN 0 liefern nichts', () => {
    expect(findStrides([], [])).toEqual([])
    expect(findStrides(null, null)).toEqual([])
    expect(findStrides([0, 1, 2], [3, 3, 3], 0)).toEqual([])
  })
})
