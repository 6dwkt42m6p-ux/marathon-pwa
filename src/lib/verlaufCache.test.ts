// @vitest-environment jsdom
// Verläufe und Runden in IndexedDB: Umzug ohne Verlust, Abbruch unschädlich, Trennen löscht alles.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeIndexedDB, type FakeIDB } from '../test/fakeIndexedDB'

const S = (id: number) => `_strava_stream_${id}`, L = (id: number) => `_strava_laps_${id}`
const verlauf = (id: number) => ({ time: [0, 1, 2], velocity_smooth: [3, 3, id] })
const pause = (ms = 20) => new Promise(r => setTimeout(r, ms))
let idb: FakeIDB
let m: typeof import('./strava/verlaufCache'), strava: typeof import('./strava')
const laden = () => idb.laeden.get('ablage') ?? new Map()

beforeEach(async () => {
  localStorage.clear(); idb = fakeIndexedDB()
  vi.stubGlobal('indexedDB', idb.indexedDB)
  vi.stubGlobal('IDBKeyRange', { bound: (von: string, bis: string) => ({ von, bis }) })
  vi.resetModules()  // jede Prüfung mit eigener Datenbankverbindung
  m = await import('./strava/verlaufCache'); strava = await import('./strava')
  localStorage.setItem('strava_tokens', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 4e9 }))
  localStorage.setItem('strava_activities', JSON.stringify([1, 2, 3].map(id => ({ id, start_date: `2026-06-0${id}` }))))
})
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })
const altbestand = () => { for (const id of [1, 2, 3]) localStorage.setItem(S(id), JSON.stringify(verlauf(id))); localStorage.setItem(L(1), '[{"a":1}]') }

describe('Umzug', () => {
  it('übernimmt alles, leert danach localStorage, lässt anderes stehen', async () => {
    altbestand(); localStorage.setItem('note_1', 'x')
    await m.zieheVerlaeufeUm()
    expect([...laden().keys()].sort()).toEqual([L(1), S(1), S(2), S(3)])
    expect(Object.keys(localStorage).filter(k => k.startsWith('_strava_'))).toEqual([])
    expect(localStorage.getItem('note_1')).toBe('x')
    expect(await m.liesVerlauf(2)).toEqual(verlauf(2))
    expect(await m.liesRunden(1)).toEqual([{ a: 1 }])
  })

  it('Schreiben scheitert: alte Schlüssel bleiben und sind weiter lesbar, der nächste Start holt es nach', async () => {
    altbestand(); idb.fehlerBeim = 'put'
    await m.zieheVerlaeufeUm()
    expect(localStorage.getItem(S(1))).not.toBeNull()
    expect(await m.liesVerlauf(1)).toEqual(verlauf(1))
    idb.fehlerBeim = null
    await m.zieheVerlaeufeUm()
    expect(laden().size).toBe(4)
    expect(localStorage.getItem(S(1))).toBeNull()
  })

  it('zu jedem Zeitpunkt liegt jeder Verlauf an mindestens einem Ort (Abbruch mittendrin)', async () => {
    altbestand()
    let verloren = 0
    const pruefe = () => { for (const id of [1, 2, 3]) if (!localStorage.getItem(S(id)) && !laden().has(S(id))) verloren++ }
    const del = Storage.prototype.removeItem
    const spy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, k: string) { del.call(this, k); pruefe() })
    await m.zieheVerlaeufeUm()
    expect(spy).toHaveBeenCalledTimes(4)
    spy.mockRestore()
    expect(verloren).toBe(0)
  })

  it('ohne IndexedDB bleibt alles beim Alten', async () => {
    vi.stubGlobal('indexedDB', undefined); altbestand()
    await m.zieheVerlaeufeUm()
    expect(await m.liesVerlauf(3)).toEqual(verlauf(3))
  })

  it('unlesbarer Altbestand stört den Rest nicht', async () => {
    altbestand(); localStorage.setItem(S(1), '{kaputt')
    await m.zieheVerlaeufeUm()
    expect(await m.liesVerlauf(1)).toBeNull()
    expect(await m.liesVerlauf(2)).toEqual(verlauf(2))
  })

  it('Trennen während des Umzugs: nichts bleibt zurück', async () => {
    altbestand()
    const p = m.zieheVerlaeufeUm()
    strava.clearTokens()
    await p; await pause()
    expect(laden().size).toBe(0)
    expect(Object.keys(localStorage).filter(k => k.startsWith('_strava_'))).toEqual([])
  })
})

describe('Betrieb', () => {
  const roh = { time: { data: [0, 1] }, velocity_smooth: { data: [3, 3] } }

  it('neu Geladenes landet in IndexedDB, der zweite Aufruf fragt nicht erneut', async () => {
    const f = vi.fn(async (u: string) => ({ ok: true, status: 200, json: async () => u.includes('laps') ? [{ a: 1 }] : roh })); vi.stubGlobal('fetch', f)
    for (let i = 0; i < 2; i++) { await strava.fetchActivityStreams(3); await strava.fetchActivityLaps(3) }
    expect(f).toHaveBeenCalledTimes(2)
    expect([...laden().keys()].sort()).toEqual([L(3), S(3)])
    expect(localStorage.getItem(S(3))).toBeNull()
  })

  it('IndexedDB nimmt nichts an: Ausweichen auf localStorage', async () => {
    idb.fehlerBeim = 'put'
    await m.merkeVerlauf(3, verlauf(3))
    expect(localStorage.getItem(S(3))).not.toBeNull()
    expect(await m.liesVerlauf(3)).toEqual(verlauf(3))
  })

  it('Kappen behält nur die neuesten, andere Ablagen bleiben', async () => {
    for (const id of [1, 2, 3]) await m.merkeVerlauf(id, verlauf(id))
    await m.merkeRunden(1, [])
    laden().set('sync_kopie', { v: 1 })
    await m.kappeVerlaeufe(2)
    expect([...laden().keys()].sort()).toEqual([S(2), S(3), 'sync_kopie'].sort())
  })

  it('Trennen löscht Verläufe und Runden, nicht die Kopie vom Mac; eine späte Antwort legt nichts mehr ab', async () => {
    await m.merkeVerlauf(1, verlauf(1)); laden().set('sync_kopie', { v: 1 })
    let antworte!: (r: unknown) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise(r => { antworte = r })))
    const p = strava.fetchActivityStreams(2)
    await vi.waitFor(() => expect(antworte).toBeTypeOf('function'))
    strava.clearTokens()
    antworte({ ok: true, status: 200, json: async () => roh })
    await p; await pause()
    expect([...laden().keys()]).toEqual(['sync_kopie'])
    expect(localStorage.getItem(S(2))).toBeNull()
  })
})
