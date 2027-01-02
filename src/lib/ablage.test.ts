import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeIndexedDB, type FakeIDB } from '../test/fakeIndexedDB'

let idb: FakeIDB
let a: typeof import('./ablage')
beforeEach(async () => { idb = fakeIndexedDB(); vi.stubGlobal('indexedDB', idb.indexedDB); vi.resetModules(); a = await import('./ablage') })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('Ablage', () => {
  it('schreibt, liest, löscht; Reihenfolge der Aufrufe bleibt', async () => {
    void a.schreibeAblage('k', { x: 1 })
    void a.loescheAblage('k')
    await a.schreibeAblage('m', 2)
    expect(await a.liesAblage('k')).toBeUndefined()
    expect(await a.liesAblage('m')).toBe(2)
  })
  it('ohne IndexedDB: lehnt ab, kein Timer bleibt', async () => {
    vi.stubGlobal('indexedDB', undefined); vi.useFakeTimers()
    await expect(a.liesAblage('k')).rejects.toThrow()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('hängendes Öffnen bricht nach der Frist ab, der nächste Versuch öffnet neu', async () => {
    vi.useFakeTimers(); idb.haengt = true
    const r = expect(a.liesAblage('k')).rejects.toThrow('antwortet nicht')
    await vi.advanceTimersByTimeAsync(3_000); await r
    idb.haengt = false
    expect(await a.liesAblage('k')).toBeUndefined()
  })
  it('gescheitertes Schreiben lehnt ab', async () => {
    idb.fehlerBeim = 'put'
    await expect(a.schreibeAblage('k', 1)).rejects.toThrow('Quota')
  })
})
