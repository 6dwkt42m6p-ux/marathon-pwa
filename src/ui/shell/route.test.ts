import { describe, it, expect } from 'vitest'
import { parseHash, buildHash, isoWoche } from './route'

describe('Hash-Adressen', () => {
  it.each([
    ['', { bereich: 'heute' }],
    ['#/heute', { bereich: 'heute' }],
    ['#/plan/2026-W52', { bereich: 'plan', detail: '2026-W52' }],
    ['#/plan/2026-W52.So-0', { bereich: 'plan', detail: '2026-W52.So-0' }],
    ['#/plan/uebersicht', { bereich: 'plan', detail: 'uebersicht' }],
    ['#/einheiten/4711', { bereich: 'einheiten', detail: '4711' }],
    ['#/form/tempo', { bereich: 'form', detail: 'tempo' }],
    ['#/form/prognose', { bereich: 'form', detail: 'prognose' }],
    ['#/profil', { bereich: 'profil' }],
  ])('%s', (hash, route) => expect(parseHash(hash)).toEqual(route))

  it('Unbekanntes und ungültige Details fallen weg', () => {
    expect(parseHash('#/nix')).toEqual({ bereich: 'heute' })
    expect(parseHash('#/plan/abc')).toEqual({ bereich: 'plan' })
    expect(parseHash('#/einheiten/x1')).toEqual({ bereich: 'einheiten' })
    expect(parseHash('#access_token=1')).toEqual({ bereich: 'heute' })
  })

  it('buildHash ist die Umkehrung', () => {
    expect(buildHash({ bereich: 'plan', detail: '2027-W01' })).toBe('#/plan/2027-W01')
    expect(buildHash({ bereich: 'form' })).toBe('#/form')
  })

  it('ISO-Kalenderwoche des Montags, auch über den Jahreswechsel', () => {
    expect(isoWoche('2026-12-21')).toBe('2026-W52')
    expect(isoWoche('2026-12-28')).toBe('2026-W53')
    expect(isoWoche('2027-01-04')).toBe('2027-W01')
  })
})
