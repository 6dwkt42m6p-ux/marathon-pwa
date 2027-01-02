// Auswertung je Lauf wird wiederverwendet, solange alle Eingaben gleich sind; sonst neu gerechnet.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const zaehler = vi.hoisted(() => ({ strides: 0, laps: 0 }))
vi.mock('./strava/classify', async o => { const m = await o<typeof import('./strava/classify')>()
  return { ...m, detectStrides: (...a: Parameters<typeof m.detectStrides>) => { zaehler.strides++; return m.detectStrides(...a) } } })
vi.mock('./vdot', async o => { const m = await o<typeof import('./vdot')>()
  return { ...m, analyzeWorkoutLaps: (...a: Parameters<typeof m.analyzeWorkoutLaps>) => { zaehler.laps++; return m.analyzeWorkoutLaps(...a) } } })

import { loadAnalyticsStreams, ANALYTICS_RESULT_KEY, STREAM_CACHE_KEY, LAPS_CACHE_KEY, type RunSummary } from './strava'
import { DURABILITY_CACHE_KEY } from './durability'

const lauf = (id: number, extra: Partial<RunSummary> = {}): RunSummary => ({
  id, name: 'Lauf', date: new Date(2026, 5, id), distanceKm: 20, durationSec: 5400, paceSec: 330, paceFmt: '5:30', elevationM: 0, ...extra })
function verlauf(n = 5400) {
  const time = Array.from({ length: n }, (_, i) => i)
  const velocity_smooth = time.map(i => i > n - 900 && i % 120 < 20 ? 5.2 : 2.9 + 0.1 * Math.sin(i / 37))
  return { time, velocity_smooth, heartrate: time.map(i => 140 + i / 600), altitude: time.map(() => 200), distance: time.map(i => i * 3) }
}
const LAPS = [[600, 2.4], [278, 3.6], [300, 2], [278, 3.6], [600, 2.4]].map(([s, v], i) =>
  ({ lap_index: i + 1, average_speed: v, distance: s * v, moving_time: s, average_heartrate: 150 }))
const LAEUFE = [lauf(1), lauf(2)]

beforeEach(() => {
  localStorage.clear(); zaehler.strides = 0; zaehler.laps = 0
  localStorage.setItem('strava_activities', JSON.stringify([1, 2].map(id => ({ id, start_date: `2026-06-0${id}T08:00:00Z` }))))
  for (const id of [1, 2]) localStorage.setItem(STREAM_CACHE_KEY(id), JSON.stringify(verlauf()))
  localStorage.setItem(LAPS_CACHE_KEY(1), JSON.stringify(LAPS))
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('kein Netz erwartet') }))
})
afterEach(() => { vi.unstubAllGlobals() })
const lade = (vdot = 48, laeufe = LAEUFE) => loadAnalyticsStreams(laeufe, laeufe.slice(0, 1), vdot)

describe('Wiederverwendung je Lauf', () => {
  it('zweiter Besuch rechnet nichts und liefert dasselbe', async () => {
    const erst = await lade()
    expect(zaehler).toEqual({ strides: 2, laps: 1 })
    expect(erst.strideDataById['1'].strideCount).toBeGreaterThan(2)
    expect(erst.workSplits['1']).toHaveLength(2)
    expect(await lade()).toEqual(erst)
    expect(zaehler).toEqual({ strides: 2, laps: 1 })
  })

  it('anderer VDOT rechnet neu, das Ergebnis entspricht einer Rechnung ohne Zwischenstand', async () => {
    await lade(48)
    const neu = await lade(53)
    expect(zaehler).toEqual({ strides: 4, laps: 2 })
    for (const id of [1, 2]) localStorage.removeItem(ANALYTICS_RESULT_KEY(id))
    expect(await lade(53)).toEqual(neu)
  })

  it('geänderte Laufdaten rechnen nur diesen Lauf neu und erneuern dessen Durability-Wert', async () => {
    await lade()
    await lade(48, [LAEUFE[0], lauf(2, { distanceKm: 19, paceSec: 340 })])
    expect(zaehler.strides).toBe(3)
    expect(JSON.parse(localStorage.getItem(DURABILITY_CACHE_KEY(2))!).distanceKm).toBe(19)
  })

  it('fehlender Durability-Wert wird nachgerechnet', async () => {
    await lade()
    const vorher = localStorage.getItem(DURABILITY_CACHE_KEY(1))
    localStorage.removeItem(DURABILITY_CACHE_KEY(1))
    await lade()
    expect(zaehler.strides).toBe(3)
    expect(localStorage.getItem(DURABILITY_CACHE_KEY(1))).toBe(vorher)
  })

  it('Ergebnis ohne Eingaben (vor dieser Änderung) wird mit vorhandenem Verlauf neu gerechnet, ohne ihn übernommen', async () => {
    await lade()
    const alt = { a: JSON.parse(localStorage.getItem(ANALYTICS_RESULT_KEY(1))!).a, v: 40, strides: { strideCount: 9, strides: [] } }
    for (const id of [1, 2]) localStorage.setItem(ANALYTICS_RESULT_KEY(id), JSON.stringify(alt))
    localStorage.removeItem(STREAM_CACHE_KEY(2))
    const r = await lade()
    expect(r.strideDataById['1'].strideCount).not.toBe(9)
    expect(r.strideDataById['2'].strideCount).toBe(9)
  })

  it('gibt zwischen den Läufen den Hauptthread frei und hört nach Abbruch auf', async () => {
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), 0)
    const r = await loadAnalyticsStreams(LAEUFE, [], 48, ctrl.signal)
    expect(zaehler.strides).toBe(1)
    expect(r.partial).toBe(true)
  })
})
