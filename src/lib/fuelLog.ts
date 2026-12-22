// Inhalt: Verpflegungsprotokoll der Laufnotiz (T-339) — reine Regeln, kein Speicher, kein Netz.
// Einstieg: normalizeFuel (Grenzen wie Desktop notes.py), sameFuel, canLogFuel, gelSize, stepCarbs,
//   gelCountText.
// Regeln: `undefined` = Schlüssel fehlt (Bestand behalten), `null` = löschen. Importiert nur Typen aus ./storage.

import type { FuelLog } from './storage'

const MAX_CARBS_G = 500
const MAX_DUR_MIN = 600
const MIN_RUN_SEC = 90 * 60
const DEFAULT_GEL_G = 30

const intIn = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

/** Gültiges fuel, `null` (löschen) oder `undefined` (fehlt oder ungültig — der Desktop verwirft es). */
export function normalizeFuel(raw: unknown): FuelLog | null | undefined {
  if (raw === null) return null
  if (typeof raw !== 'object') return undefined
  const { carbs_g, gut, dur_min, date } = raw as Partial<FuelLog>
  if (!intIn(carbs_g, 0, MAX_CARBS_G) || !intIn(gut, 1, 5) || !intIn(dur_min, 1, MAX_DUR_MIN)) return undefined
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined
  return { carbs_g, gut, dur_min, date }
}

/** Vergleich nach Normalisierung; `null`, fehlend und ungültig gelten als „kein Eintrag“. */
export function sameFuel(a: unknown, b: unknown): boolean {
  const x = normalizeFuel(a) ?? null, y = normalizeFuel(b) ?? null
  if (!x || !y) return x === y
  return x.carbs_g === y.carbs_g && x.gut === y.gut && x.dur_min === y.dur_min && x.date === y.date
}

/** Läufe ab 90 min; über 600 min lässt der Wire-Vertrag keinen Eintrag zu. */
export function canLogFuel(durationSec: number): boolean {
  return durationSec >= MIN_RUN_SEC && Math.round(durationSec / 60) <= MAX_DUR_MIN
}

export function gelSize(gelG: unknown): number {
  return intIn(gelG, 1, MAX_CARBS_G) ? gelG : DEFAULT_GEL_G
}

/** Nächstes Vielfaches der Gelgröße; `null`, wenn der Schritt die Grenzen verlässt. Ohne Wert: − ergibt 0, + ein Gel. */
export function stepCarbs(carbs: number | null, dir: 1 | -1, gelG: number): number | null {
  if (carbs === null) return dir === 1 ? gelG : 0
  const next = (dir === 1 ? Math.floor(carbs / gelG) + 1 : Math.ceil(carbs / gelG) - 1) * gelG
  return next < 0 || next > MAX_CARBS_G ? null : next
}

export function gelCountText(carbs: number, gelG: number): string {
  const n = carbs / gelG
  return Number.isInteger(n) ? String(n) : `≈ ${n.toFixed(1).replace('.', ',')}`
}
