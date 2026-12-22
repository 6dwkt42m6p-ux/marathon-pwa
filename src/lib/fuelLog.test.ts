// T-339: Grenzen des Wire-Vertrags und Schrittlogik der Gels.
import { describe, it, expect } from 'vitest'
import { canLogFuel, gelCountText, gelSize, normalizeFuel, sameFuel, stepCarbs } from './fuelLog'

const F = { carbs_g: 90, gut: 4, dur_min: 120, date: '2026-12-20' }

describe('normalizeFuel', () => {
  it('Grenzwerte gültig, null und fehlend bleiben unterscheidbar', () => {
    for (const o of [{ carbs_g: 0 }, { carbs_g: 500 }, { gut: 1 }, { gut: 5 }, { dur_min: 1 }, { dur_min: 600 }]) {
      expect(normalizeFuel({ ...F, ...o })).toEqual({ ...F, ...o })
    }
    expect(normalizeFuel(null)).toBeNull()
    expect(normalizeFuel(undefined)).toBeUndefined()
  })
  it('außerhalb der Grenzen, falscher Typ oder fehlendes Feld: verworfen', () => {
    for (const o of [{ carbs_g: -1 }, { carbs_g: 501 }, { carbs_g: 1.5 }, { gut: 0 }, { gut: 6 }, { dur_min: 0 },
      { dur_min: 601 }, { date: '20.12.2026' }, { date: undefined }, { gut: '4' }]) {
      expect(normalizeFuel({ ...F, ...o })).toBeUndefined()
    }
    expect(normalizeFuel('x')).toBeUndefined()
  })
  it('sameFuel: null, fehlend und ungültig sind gleich „kein Eintrag“', () => {
    expect(sameFuel(null, undefined)).toBe(true)
    expect(sameFuel({ ...F, gut: 9 }, null)).toBe(true)
    expect(sameFuel(F, null)).toBe(false)
    expect(sameFuel(F, { date: F.date, dur_min: 120, gut: 4, carbs_g: 90 })).toBe(true)
  })
})

describe('Eingabe', () => {
  it('Läufe von 90 bis 600 min', () => {
    expect([5399, 5400, 36000, 36060].map(canLogFuel)).toEqual([false, true, true, false])
  })
  it('Gelgröße: Desktop-Wert, sonst 30', () => {
    expect([25, 0, null, undefined, NaN].map(gelSize)).toEqual([25, 30, 30, 30, 30])
  })
  it('Schritte: aus leer 0 bzw. 1 Gel, krumme Werte zum nächsten Vielfachen, Grenzen 0–500', () => {
    expect([stepCarbs(null, 1, 30), stepCarbs(null, -1, 30)]).toEqual([30, 0])
    expect([stepCarbs(70, 1, 30), stepCarbs(70, -1, 30)]).toEqual([90, 60])
    expect([stepCarbs(60, 1, 30), stepCarbs(60, -1, 30)]).toEqual([90, 30])
    expect([stepCarbs(0, -1, 30), stepCarbs(480, 1, 30)]).toEqual([null, null])
  })
  it('Anzahl: ganze Gels glatt, sonst gerundet mit ≈', () => {
    expect([gelCountText(90, 30), gelCountText(70, 30), gelCountText(0, 30)]).toEqual(['3', '≈ 2,3', '0'])
  })
})
