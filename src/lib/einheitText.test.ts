// T-348: Plan-Texte lesbar machen (erfundene Werte).
import { describe, it, expect } from 'vitest'
import { klartext } from './einheitText'

describe('klartext', () => {
  it.each([
    ['@ 5:40–6:00 /km', '5:40–6:00 /km'],
    ['5×1000 m @ 4:15 /km', '5 × 1000 m in 4:15 /km'],
  ])('%s', (alt, neu) => expect(klartext(alt)).toBe(neu))
})
