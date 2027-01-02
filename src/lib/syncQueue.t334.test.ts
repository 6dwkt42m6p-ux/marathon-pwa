// T-334: Schreib-Warteschlange, Timeout und Generationszähler von sync.json.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchSync } from './githubSync'
import { pushWeekOverride, pushPlanRecomputeRequest, flushPendingSync } from './syncActions'
import { markWeekOverridePending, isWeekOverridePending, saveWeekMap, applyRemoteWeekOverrides } from './storage'

const WK = '2026-12-14'
const enc = (o: any) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
const dec = (s: string) => JSON.parse(decodeURIComponent(escape(atob(s))))
const R = (status: number, body: any = {}) => ({ ok: status < 300, status, json: async () => body })

let remote: any, sha: number, log: string[], calls: any[]
/** Je PUT in Reihenfolge: eigener Ablauf; `ok()` wendet den Schreibzugriff an. */
let puts: Array<(ok: () => any, o: any) => Promise<any>>
let getGates: Array<Promise<void>>

beforeEach(async () => {
  localStorage.clear(); localStorage.setItem('github_sync_token', 't')
  remote = {}; sha = 1; log = []; calls = []; puts = []; getGates = []
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o: any = {}) => {
    calls.push(o)
    if (o.method === 'PUT') {
      const b = JSON.parse(o.body)
      const ok = () => {
        if (b.sha !== `s${sha}`) return R(409)
        remote = dec(b.content); sha++; return R(200, { content: { sha: `s${sha}` } })
      }
      log.push('PUT start')
      try { return await (puts.shift() ?? (async (f: () => any) => f()))(ok, o) } finally { log.push('PUT end') }
    }
    const snap = R(200, { content: enc(remote), sha: `s${sha}` })
    const g = getGates.shift()
    if (g) await g
    return snap
  }))
  await fetchSync(true)
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function gate() { let open!: () => void; const wait = new Promise<void>(r => { open = r }); return { wait, open } }
const tick = () => new Promise(r => setTimeout(r, 10))
/** Wie TodayWorkout.persistWeek: lokal speichern, markieren, pushen. */
let n = 0
function swapTo(map: Record<string, string>) {
  saveWeekMap(WK, map)
  return pushWeekOverride(WK, map, markWeekOverridePending(WK, `stamp-${n++}`))
}
const slowThen = (wait: Promise<void>) => async (ok: () => any) => { await wait; return ok() }
const fail = async () => R(500)
const snapshot = async () => (await fetchSync())!
const A = { Di: 'Sa', Sa: 'Di' }

describe('Warteschlange', () => {
  it('Flush und Neuberechnungs-Push laufen nie parallel zu einem Tausch-Push', async () => {
    const g = gate(); puts = [slowThen(g.wait)]
    const stale = await snapshot()
    const p1 = swapTo(A)
    const p2 = flushPendingSync(stale.data, stale.sha)
    const p3 = pushPlanRecomputeRequest()
    await tick(); expect(log).toEqual(['PUT start'])
    g.open(); await Promise.all([p1, p2, p3])
    expect(log.filter((_, i) => i % 2 === 0).every(e => e === 'PUT start')).toBe(true)
    expect(log.filter((_, i) => i % 2 === 1).every(e => e === 'PUT end')).toBe(true)
    expect(remote.weekOverrides[WK]).toEqual(A); expect(remote.planRecomputeRequested).toBe(true)
  })
  it('Flush allein blockiert sich nicht selbst', async () => {
    saveWeekMap(WK, A); markWeekOverridePending(WK)
    const s = await snapshot(); await flushPendingSync(s.data, s.sha)
    expect(remote.weekOverrides[WK]).toEqual(A); expect(isWeekOverridePending(WK)).toBe(false)
  })
  it('ein Fehler blockiert die folgenden Schreibzugriffe nicht', async () => {
    puts = [async () => R(403)]
    const p1 = swapTo(A); const p2 = swapTo({ Di: 'Do' })
    await expect(p1).rejects.toThrow(); await expect(p2).resolves.toBe(true)
    expect(remote.weekOverrides[WK]).toEqual({ Di: 'Do' }); expect(isWeekOverridePending(WK)).toBe(false)
  })
  it('jeder Request hat ein 15-s-Timeout; nach Abbruch läuft der nächste Push', async () => {
    const ctrls: AbortController[] = []
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => { const c = new AbortController(); ctrls.push(c); return c.signal })
    puts = [(_ok, o) => new Promise((_r, rej) => o.signal.addEventListener('abort', () => rej(new Error('timeout'))))]
    calls = []
    const p1 = swapTo(A); const p1Failed = expect(p1).rejects.toThrow('timeout'); const p2 = swapTo({ Di: 'Do' })
    await tick(); expect(remote.weekOverrides).toBeUndefined()
    ctrls.at(-1)!.abort(); await p1Failed; await p2
    expect(remote.weekOverrides[WK]).toEqual({ Di: 'Do' })
    expect(spy.mock.calls.every(c => c[0] === 15_000)).toBe(true)
    expect(calls.every(o => o.signal)).toBe(true)
    expect(calls.filter(o => o.method !== 'PUT').every(o => o.cache === 'no-store')).toBe(true)
  })
})

describe('zwei schnelle Tausche, einer scheitert', () => {
  it('der erste scheitert: der zweite steht remote, nichts pending', async () => {
    puts = [fail]
    const p1 = swapTo(A); const p2 = swapTo({ Di: 'Do' })
    await expect(p1).rejects.toThrow(); await p2
    expect(remote.weekOverrides[WK]).toEqual({ Di: 'Do' }); expect(isWeekOverridePending(WK)).toBe(false)
  })
  it('der zweite scheitert: bleibt pending und wird per Flush nachgeholt', async () => {
    const stale = await snapshot()
    puts = [async ok => ok(), fail]
    const p1 = swapTo(A); const p2 = swapTo({})
    await p1; await expect(p2).rejects.toThrow()
    expect(isWeekOverridePending(WK)).toBe(true)
    // Vor beiden Pushes geladener Stand ({}) sieht wie bestätigt aus, ist aber überholt.
    await flushPendingSync(stale.data, stale.sha)
    expect(remote.weekOverrides[WK]).toEqual({}); expect(isWeekOverridePending(WK)).toBe(false)
  })
})

describe('veralteter Stand während eines laufenden Pushs', () => {
  it('App-Start-Abgleich löscht den Marker nicht', async () => {
    const stale = await snapshot()
    const g = gate(); puts = [slowThen(g.wait), fail]
    const p1 = swapTo(A); const p2 = swapTo({}); const p2Failed = expect(p2).rejects.toThrow()
    applyRemoteWeekOverrides(stale.data.weekOverrides)
    expect(isWeekOverridePending(WK)).toBe(true)
    const flushed = flushPendingSync(stale.data, stale.sha)
    g.open(); await p1; await p2Failed; await flushed
    expect(remote.weekOverrides[WK]).toEqual({}); expect(isWeekOverridePending(WK)).toBe(false)
  })
  it('Flush vor zwei wartenden Tauschen rührt deren Woche nicht an', async () => {
    const g = gate(); puts = [slowThen(g.wait), async ok => ok(), fail]
    const s = await snapshot()
    const other = pushPlanRecomputeRequest()
    const flushed = flushPendingSync(s.data, s.sha)
    const p1 = swapTo(A); const p2 = swapTo({}); const p2Failed = expect(p2).rejects.toThrow()
    g.open(); await other; await flushed; await p1; await p2Failed
    expect(remote.weekOverrides[WK]).toEqual(A); expect(isWeekOverridePending(WK)).toBe(true)
  })
  it('nach Abschluss der Pushes beendet der Abgleich bestätigte Marker wieder', async () => {
    await swapTo(A)
    markWeekOverridePending(WK)
    applyRemoteWeekOverrides((await snapshot()).data.weekOverrides)
    expect(isWeekOverridePending(WK)).toBe(false)
  })
})

describe('Leseanfragen und Schreibzugriffe', () => {
  it('force nach einem Push bekommt nicht die alte laufende Anfrage', async () => {
    const g = gate(); getGates = [g.wait]
    const old = fetchSync(true)
    remote = { settings: { vor: 1 } }  // Stand, den die alte Anfrage nicht mehr sieht
    sha++
    await swapTo(A)
    const fresh = await fetchSync(true)
    expect(fresh!.data.weekOverrides![WK]).toEqual(A)
    g.open()
    expect((await old)!.data.weekOverrides![WK]).toEqual(A)
    expect((await fetchSync())!.data.weekOverrides![WK]).toEqual(A)
  })
  it('PUT ohne sha in der Antwort: alte laufende Anfrage wird neu gelesen', async () => {
    const g = gate(); getGates = [g.wait]
    const old = fetchSync(true)
    puts = [async ok => { ok(); return R(200) }]
    await swapTo(A)
    const joined = fetchSync()
    g.open()
    for (const r of [await old, await joined]) expect(r!.data.weekOverrides![WK]).toEqual(A)
  })
  it('PUT mit unbekanntem Ausgang (Netzfehler nach Übernahme): Cache gilt nicht mehr', async () => {
    puts = [async ok => { ok(); throw new TypeError('network') }]
    await expect(swapTo(A)).rejects.toThrow('network')
    expect((await fetchSync())!.data.weekOverrides![WK]).toEqual(A)
  })
})
