// Bereich Form lädt nicht bei jedem Besuch neu und rechnet nur bei geänderten Aktivitäten neu.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useAnalysisData } from './useAnalysisData'
import { loadSettings } from '../lib/storage'
import { syncActivities } from '../lib/strava'

vi.mock('./useSyncData', () => ({ useSyncData: () => ({ data: null, plan: null, loading: false }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const akt = (id: number, name = 'Lauf') => ({ id, name, type: 'Run', sport_type: 'Run', start_date: '2027-01-01T08:00:00Z',
  start_date_local: '2027-01-01T09:00:00Z', distance: 1e4, moving_time: 3600, elapsed_time: 3600, total_elevation_gain: 0, average_speed: 2.8 })
let listen: number, server: unknown[], stand: unknown[], root: Root
const settings = loadSettings()
function Probe() { const d = useAnalysisData({ settings, effectiveVdot: 48 }); stand.push(d.allActs); return <p>{d.allActs.map(a => a.name).join()}</p> }
const besuch = async () => {
  const c = document.createElement('div'); root = createRoot(c); stand = []
  await act(async () => root.render(<Probe />)); await act(async () => { await new Promise(r => setTimeout(r, 30)) })
  return c
}
beforeEach(() => {
  localStorage.clear(); listen = 0; server = [akt(1)]
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T12:00:00') })
  localStorage.setItem('strava_tokens', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 4e9 }))
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    if (u.includes('/athlete/activities')) { listen++; return { ok: true, status: 200, json: async () => structuredClone(server) } }
    return { ok: false, status: 404 }
  }))
})
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals() })

it('innerhalb von 60 s kein neuer Abruf, danach schon', async () => {
  await besuch(); expect(listen).toBe(1)
  await act(async () => root.unmount())
  vi.setSystemTime(new Date('2027-01-02T12:00:40')); await besuch(); expect(listen).toBe(1)
  await act(async () => root.unmount())
  vi.setSystemTime(new Date('2027-01-02T12:01:10')); await besuch(); expect(listen).toBe(2)
})

it('unveränderte Liste löst keine Neuberechnung aus, eine geänderte sofort (auch von anderer Stelle geladen)', async () => {
  const c = await besuch()
  const vorher = stand.at(-1)
  await act(async () => { await syncActivities(52) })  // „Jetzt laden“ umgeht die Drosselung
  expect(listen).toBe(2)
  expect(stand.at(-1)).toBe(vorher)
  server = [akt(1, 'Umbenannt')]
  await act(async () => { await syncActivities(52) })
  expect(c.textContent).toBe('Umbenannt')
})

it('gleichzeitige Abrufe teilen sich eine Anfrage', async () => {
  await besuch(); listen = 0
  await act(async () => { await Promise.all([syncActivities(52), syncActivities(52)]) })
  expect(listen).toBe(1)
})
