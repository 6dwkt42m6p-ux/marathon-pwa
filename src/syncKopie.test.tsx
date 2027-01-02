// Gerätekopie von sync.json: Offline-Start, Anzeige des Stands, nie Grundlage eines Pushs.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fakeIndexedDB, type FakeIDB } from './test/fakeIndexedDB'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const WK = '2026-12-14'
const ses = (tag: string, typ: string, km: number) => ({ tag, original_tag: tag, typ, km, vorgabe: '', struktur: '', dauer: '', hinweis: '' })
const plan = (vdot: number, km = 7) => ({ schemaVersion: 2, generatedAt: '2026-12-11T18:39:48Z', generatedBy: 'streamlit', vdot, paces: { E_low: '6:00', E_high: '5:30', M: '4:40', T: '4:20', I: '4:00', R: '3:50' }, inputHash: 'x',
  weeks: [{ week_nr: 1, week_start: WK, phase: 'Aufbau', planned_km: 48, is_current: true, sessions: [ses('Mo', 'Regeneration', km), ses('Mi', 'Ausdauer', 10)] }] })
const enc = (o: any) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
const dec = (s: string) => JSON.parse(decodeURIComponent(escape(atob(s))))
const R = (status: number, body: any) => ({ ok: status < 300, status, json: async () => body })

let idb: FakeIDB, remote: any, sha: number, netz: boolean, puts: any[]
let c: HTMLDivElement, root: Root
const warte = (ms = 40) => act(async () => { await new Promise(r => setTimeout(r, ms)) })
const kopie = () => idb.laeden.get('ablage')?.get('sync_kopie') as any

/** Neuer App-Start: frische Module, gleicher Gerätespeicher. */
async function start(hash = '#/heute') {
  await act(async () => root.unmount())
  vi.resetModules()
  window.history.replaceState(null, '', `/${hash}`)
  const App = (await import('./App')).default
  root = createRoot(c)
  await act(async () => root.render(<App />))
  await warte()
}

beforeEach(() => {
  localStorage.clear(); localStorage.setItem('github_sync_token', 't')
  idb = fakeIndexedDB(); vi.stubGlobal('indexedDB', idb.indexedDB)
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-14T18:00:00'))
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any
  remote = { plan: plan(48) }; sha = 1; netz = true; puts = []
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o: any = {}) => {
    if (!netz) throw new TypeError('Failed to fetch')
    if (o.method === 'PUT') {
      const b = JSON.parse(o.body); puts.push(b)
      if (b.sha !== `s${sha}`) return R(409, {})
      remote = dec(b.content); sha++; return R(200, { content: { sha: `s${sha}` } })
    }
    return R(200, { content: enc(remote), sha: `s${sha}` })
  }))
  c = document.body.appendChild(document.createElement('div')); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

describe('Gerätekopie', () => {
  it('Offline-Start zeigt den letzten Plan mit „Stand vom“, Verschieben ist gesperrt', async () => {
    await start()
    expect(c.textContent).not.toContain('Stand vom')
    netz = false; vi.setSystemTime(new Date('2026-12-14T21:00:00'))
    await start()
    expect(c.textContent).toContain('Diese Woche')
    expect(c.textContent).toContain('7 km')
    expect(c.textContent).toContain('Stand vom 14. Dez., 18:00')
    expect(c.textContent).toContain('Verschieben geht wieder')
    expect([...c.querySelectorAll('button')].map(b => b.textContent)).not.toContain('Verschieben')
  })

  it('Netz zurück: frischer Stand ersetzt die Kopie, Hinweis und Sperre verschwinden', async () => {
    await start(); netz = false; await start()
    remote = { plan: plan(51, 9) }; sha++; netz = true
    await act(async () => { window.dispatchEvent(new Event('online')) }); await warte()
    expect(c.textContent).toContain('9 km')
    expect(c.textContent).not.toContain('Stand vom')
    expect([...c.querySelectorAll('button')].map(b => b.textContent)).toContain('Verschieben')
    expect(kopie().data.plan.vdot).toBe(51)
  })

  it('zeigt die Kopie sofort, während das Netz noch antwortet', async () => {
    await start()
    vi.setSystemTime(new Date('2026-12-14T21:00:00'))
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    await start()
    expect(c.textContent).toContain('7 km')
    expect(c.textContent).toContain('Stand vom 14. Dez., 18:00, wird aktualisiert…')
  })

  it('Push beruht nie auf der Kopie: offen Gebliebenes geht auf den frischen Stand samt dessen sha', async () => {
    await start()
    const { markWeekOverridePending, saveWeekMap } = await import('./lib/storage')
    saveWeekMap(WK, { Mo: 'Di' }); markWeekOverridePending(WK)
    netz = false; puts = []
    await start()
    expect(puts).toEqual([])
    // Der Mac hat inzwischen alles geändert.
    remote = { plan: plan(55, 12), weekOverrides: { '2026-12-21': { Fr: 'Sa' } }, settings: { neu: 1 } }; sha = 40; netz = true
    await start()
    const push = puts.map(p => ({ sha: p.sha, d: dec(p.content) })).find(p => p.d.weekOverrides?.[WK])!
    expect(push.sha).toMatch(/^s4\d$/)
    expect(push.d.plan).toEqual(plan(55, 12))
    expect(push.d.settings).toEqual({ neu: 1 })
    expect(push.d.weekOverrides).toEqual({ '2026-12-21': { Fr: 'Sa' }, [WK]: { Mo: 'Di' } })
  })

  it('Die Kopie enthält keine sha; ohne Netz scheitert jede Schreibaktion ohne PUT', async () => {
    await start(); netz = false; puts = []; await start()
    expect(Object.keys(kopie()).sort()).toEqual(['data', 'geladenAm', 'v'])
    const a = await import('./lib/syncActions')
    await a.saveWeekSwap(WK, { Mo: 'Di' })
    await a.saveAppSettings({ weekly_km: 50 })
    await expect(a.pushPlanRecomputeRequest()).rejects.toThrow()
    netz = true; remote = { plan: plan(60) }; sha = 7
    await a.pushPlanRecomputeRequest()
    expect(puts).toHaveLength(1)
    expect(puts[0].sha).toBe('s7')
    expect(dec(puts[0].content).plan.vdot).toBe(60)
  })

  it('eigener Push aktualisiert die Kopie, der nächste Offline-Start kennt den Tausch', async () => {
    await start()
    const a = await import('./lib/syncActions')
    await act(async () => { await a.saveWeekSwap(WK, { Mo: 'Di', Di: 'Mo' }) })
    await warte()
    expect(kopie().data.weekOverrides).toEqual({ [WK]: { Mo: 'Di', Di: 'Mo' } })
  })

  it('Zugang entfernen löscht die Kopie, auch wenn gerade noch geladen wird', async () => {
    await start()
    const gs = await import('./lib/githubSync')
    const laeuft = gs.fetchSync(true)
    gs.clearToken()
    await laeuft; await warte()
    expect(kopie()).toBeUndefined()
    expect(gs.letzterStand()).toBeNull()
  })

  it('Kopie ohne Zugang (Löschen war gescheitert) wird beim Start nicht gezeigt und entfernt', async () => {
    await start(); localStorage.removeItem('github_sync_token'); await start()
    expect(c.textContent).toContain('Noch kein Trainingsplan')
    expect(kopie()).toBeUndefined()
  })

  it.each([
    ['kein Objekt', 'x'], ['andere Version', { v: 99, geladenAm: 1, data: {} }], ['ohne Zeit', { v: 1, data: {} }],
    ['Wochen kaputt', { v: 1, geladenAm: 1, data: { plan: { weeks: [{}] } } }],
  ])('ungültige Kopie stört den Start nicht: %s', async (_n, wert) => {
    await start(); idb.laeden.get('ablage')!.set('sync_kopie', wert); netz = false
    await start()
    expect(c.textContent).toContain('Noch kein Trainingsplan')
  })

  it.each(['open', 'put'] as const)('Ablage-Fehler bei %s: App läuft wie bisher', async art => {
    idb.fehlerBeim = art
    await start()
    expect(c.textContent).toContain('7 km')
  })

  it('hängende Datenbank hält den Online-Start nicht auf', async () => {
    idb.haengt = true
    await start()
    expect(c.textContent).toContain('7 km')
  })
})
