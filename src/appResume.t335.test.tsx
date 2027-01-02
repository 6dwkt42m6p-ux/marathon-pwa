// T-335: App.tsx holt bei Rückkehr/online Remote-Werte und flusht; Settings nur beim ersten Start.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from './App'
import { loadSettings, saveSettings, markWeekOverridePending, isWeekOverridePending } from './lib/storage'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
// Geprüft wird, was App an die Oberfläche durchreicht, nicht deren Darstellung.
vi.mock('./ui/shell/NeueAnsicht', () => ({ default: (p: { effectiveVdot: number }) => <div>VDOT {p.effectiveVdot.toFixed(1)}</div> }))

const WK = '2026-12-14'
let remote: any, sha: number, gets: number, puts: number
const enc = (o: any) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
const dec = (s: string) => JSON.parse(decodeURIComponent(escape(atob(s))))
const R = (status: number, body: any) => ({ ok: status < 300, status, json: async () => body })
const plan = (vdot: number) => ({ schemaVersion: 2, generatedAt: '2026-12-11T18:39:48Z', generatedBy: 'streamlit', vdot, paces: { E_low: '6:00', E_high: '5:30', M: '4:40', T: '4:20', I: '4:00', R: '3:50' }, inputHash: 'x', weeks: [] })
let c: HTMLDivElement, root: Root

beforeEach(() => {
  localStorage.clear(); localStorage.setItem('github_sync_token', 't')
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2027-01-10T18:00:00'))
  remote = { plan: plan(48), settings: { currentWeeklyKm: 40 } }; sha = 1; gets = 0; puts = 0
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o: any = {}) => {
    if (o.method === 'PUT') {
      const b = JSON.parse(o.body); puts++
      if (b.sha !== `s${sha}`) return R(409, {})
      remote = dec(b.content); sha++; return R(200, { content: { sha: `s${sha}` } })
    }
    gets++; return R(200, { content: enc(remote), sha: `s${sha}` })
  }))
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers(); vi.unstubAllGlobals() })
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 30)) })

it('Rückkehr: neuer VDOT, Flush auf frischem Stand trotz 60-s-Cache, Settings bleiben, eine Anfrage', async () => {
  await act(async () => root.render(<App />)); await settle()
  expect(loadSettings().currentWeeklyKm).toBe(40)
  saveSettings({ ...loadSettings(), currentWeeklyKm: 55 })  // gerade lokal geändert
  localStorage.setItem(`week_override_${WK}`, JSON.stringify([{ originalDay: 'Di', currentDay: 'Mi' }]))
  markWeekOverridePending(WK)
  remote = { ...remote, plan: plan(51), weekOverrides: { '2026-12-07': { Mo: 'Di' } } }; sha++
  vi.setSystemTime(new Date('2027-01-10T18:00:20'))  // innerhalb der Cache-TTL
  const g = gets, p = puts  // der Start schreibt selbst (Recompute-Anforderung nach Settings-Übernahme)
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')) })
  await settle()
  expect(gets).toBe(g + 1); expect(puts).toBe(p + 1)
  expect(remote.weekOverrides).toEqual({ '2026-12-07': { Mo: 'Di' }, [WK]: { Di: 'Mi' } })
  expect(isWeekOverridePending(WK)).toBe(false)
  expect(c.textContent).toContain('VDOT 51.0')
  expect(loadSettings().currentWeeklyKm).toBe(55)
})

it('ohne Token keine Anfrage; nach dem Verbinden holt die Rückkehr; Unmount meldet ab', async () => {
  localStorage.removeItem('github_sync_token')
  await act(async () => root.render(<App />)); await settle()
  await act(async () => { window.dispatchEvent(new Event('online')) }); await settle()
  expect(gets).toBe(0)
  localStorage.setItem('github_sync_token', 't')
  await act(async () => { window.dispatchEvent(new Event('online')) }); await settle()
  expect(gets).toBe(1)
  await act(async () => root.unmount()); root = createRoot(c)
  vi.setSystemTime(new Date('2027-01-10T20:00:00'))
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')) }); await settle()
  expect(gets).toBe(1)
})
