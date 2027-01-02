// T-352: Start der App — Strava-Rückkehr führt ins Profil und tauscht den Code, alter Schalter-Schlüssel verschwindet,
// ohne Daten vom Mac steht ein Hinweis da.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from './App'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const strava = vi.hoisted(() => ({ exchangeCode: vi.fn(async () => {}), syncActivities: vi.fn(async () => []) }))
vi.mock('./lib/strava', async o => ({ ...(await o<object>()), ...strava }))

let c: HTMLDivElement, root: Root
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); strava.exchangeCode.mockClear(); strava.syncActivities.mockClear()
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('kein Netz') }))
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => {
  await act(async () => root.unmount()); c.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/')
})
const start = async () => {
  await act(async () => root.render(<App />))
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
}

describe('App-Start', () => {
  it('Rückkehr von Strava mit ?code= zeigt das Profil, tauscht den Code und synchronisiert', async () => {
    localStorage.setItem('strava_oauth_state', 'x')
    window.history.replaceState(null, '', '/?code=abc&state=x')
    await start()
    expect(window.location.hash).toBe('#/profil')
    expect(strava.exchangeCode.mock.calls).toEqual([['abc']])
    expect(strava.syncActivities).toHaveBeenCalledWith(52)
    expect(window.location.search).toBe('')
  })

  it('erste Nutzung ohne Daten vom Mac: Hinweis mit Weg ins Profil', async () => {
    window.history.replaceState(null, '', '/#/heute')
    await start()
    expect(c.textContent).toContain('Noch kein Trainingsplan')
    expect(c.textContent).toContain('Richte im Profil den Geräte-Abgleich ein')
    const knopf = [...c.querySelectorAll('button')].find(b => b.textContent === 'Zum Profil')!
    await act(async () => knopf.click())
    expect(window.location.hash).toBe('#/profil')
  })
})
