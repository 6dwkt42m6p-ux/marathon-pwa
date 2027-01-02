// Nachladen je Besuch begrenzt: neueste zuerst, Vorhandenes zählt immer, Unvollständiges bleibt erkennbar.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { loadAnalyticsStreams, abrufBudget, LAPS_CACHE_KEY, type RunSummary } from './strava'

const lauf = (id: number): RunSummary => ({
  id, name: 'Lauf', date: new Date(2026, 0, id), distanceKm: 10, durationSec: 3600, paceSec: 360, paceFmt: '6:00', elevationM: 0 })
const LAEUFE = [1, 2, 3, 4, 5, 6].map(lauf)  // älteste zuerst
let geholt: string[]
let antwort: (url: string) => Promise<unknown>
const ok = (d: unknown) => ({ ok: true, status: 200, json: async () => d })
const daten = async (url: string) => ok(url.includes('/laps') ? [] : { time: { data: [0, 1] }, velocity_smooth: { data: [3, 3] } })

beforeEach(() => {
  localStorage.clear(); geholt = []; antwort = daten
  localStorage.setItem('strava_tokens', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 4e9 }))
  localStorage.setItem('strava_activities', JSON.stringify(LAEUFE.map(l => ({ id: l.id, start_date: l.date.toISOString() }))))
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    geholt.push(url.replace(/.*activities\/(\d+)\/(\w)\w+.*/, '$2$1')); return antwort(url)
  }))
})
afterEach(() => vi.unstubAllGlobals())

describe('Abruf-Budget', () => {
  it('holt je Besuch nur die neuesten fehlenden, der Rest folgt bei späteren Besuchen', async () => {
    const erst = await loadAnalyticsStreams(LAEUFE, LAEUFE.slice(0, 3), 48, undefined, { streams: 4, laps: 1 })
    expect(geholt).toEqual(['s6', 's5', 's4', 's3', 'l3'])
    expect(erst).toMatchObject({ partial: true, fetched: 5, total: 9 })
    geholt = []
    const zweit = await loadAnalyticsStreams(LAEUFE, LAEUFE.slice(0, 3), 48, undefined, { streams: 4, laps: 2 })
    expect(geholt).toEqual(['s2', 's1', 'l2', 'l1'])
    expect(zweit).toMatchObject({ partial: false, fetched: 9, total: 9 })
  })

  it('ein erneuter Lauf im selben Besuch (neuer VDOT) teilt sich das Budget', async () => {
    const budget = { streams: 2, laps: 0 }
    await loadAnalyticsStreams(LAEUFE, [], 48, undefined, budget)
    await loadAnalyticsStreams(LAEUFE, [], 50, undefined, budget)
    expect(geholt).toEqual(['s6', 's5'])
  })

  it('Netzfehler: Vorhandenes wird trotzdem ausgewertet, kein weiterer Versuch', async () => {
    await loadAnalyticsStreams(LAEUFE.slice(0, 2), [], 48)
    localStorage.setItem(LAPS_CACHE_KEY(1), '[]')
    geholt = []; antwort = async () => { throw new TypeError('Failed to fetch') }
    const r = await loadAnalyticsStreams(LAEUFE, LAEUFE.slice(0, 2), 48)
    expect(geholt).toEqual(['s6'])
    expect(r).toMatchObject({ partial: true, fetched: 3, total: 8 })
  })

  it('429: kein weiterer Abruf, Vorhandenes zählt', async () => {
    await loadAnalyticsStreams(LAEUFE.slice(0, 2), [], 48)
    geholt = []; antwort = async () => ({ ok: false, status: 429 })
    const r = await loadAnalyticsStreams(LAEUFE, LAEUFE.slice(0, 1), 48)
    expect(geholt).toEqual(['s6'])
    expect(r).toMatchObject({ partial: true, fetched: 2 })
  })

  it('Einheit ohne Messdaten (404) wird gemerkt und verbraucht kein Budget beim nächsten Besuch', async () => {
    antwort = async url => url.includes('/6/') ? { ok: false, status: 404 } : daten(url)
    await loadAnalyticsStreams(LAEUFE, [], 48, undefined, { streams: 1, laps: 0 })
    await loadAnalyticsStreams(LAEUFE, [], 48, undefined, { streams: 1, laps: 0 })
    expect(geholt).toEqual(['s6', 's5'])
  })

  it('Serverfehler wird nicht gemerkt', async () => {
    antwort = async () => ({ ok: false, status: 500 })
    await loadAnalyticsStreams(LAEUFE.slice(0, 1), [], 48)
    await loadAnalyticsStreams(LAEUFE.slice(0, 1), [], 48)
    expect(geholt).toEqual(['s1', 's1'])
  })

  it('ohne nutzbaren Zugang bleiben fehlende Einheiten als unvollständig erkennbar', async () => {
    localStorage.removeItem('strava_tokens')
    expect(await loadAnalyticsStreams(LAEUFE, [], 48)).toMatchObject({ partial: true, fetched: 0 })
  })

  it('Standard je Besuch bleibt weit unter dem Strava-Limit von 100 Abrufen je 15 Minuten', () => {
    const b = abrufBudget()
    expect(b.streams + b.laps).toBeLessThanOrEqual(50)
    expect(abrufBudget()).not.toBe(b)
  })
})
