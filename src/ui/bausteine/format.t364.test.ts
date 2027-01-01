// T-364: Das Jahr im Wochenkopf gehört zum Enddatum, hinter dem es steht.
import { describe, it, expect } from 'vitest'
import { vonBisJahr } from './format'

describe('T-364 Woche mit Jahr', () => {
  it('über den Jahreswechsel gilt das Jahr des Sonntags', () => {
    expect(vonBisJahr('2026-12-28')).toBe('28. Dez. – 3. Jan. 2027')
  })
  it('innerhalb eines Jahres unverändert', () => {
    expect(vonBisJahr('2026-12-21')).toBe('21. Dez. – 27. Dez. 2026')
    expect(vonBisJahr('2027-01-04')).toBe('4. Jan. – 10. Jan. 2027')
  })
})
