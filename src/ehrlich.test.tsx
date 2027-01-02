// Ehrliche Bedienung: Rückfrage vor dem Trennen, Fehler des automatischen Abgleichs sichtbar, keine Rohtexte.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from './App'
import { clearToken, hasToken } from './lib/githubSync'
import { loeseFehler } from './lib/autoFehler'
import { isAuthenticated, STRAVA_REAUTH_KEY } from './lib/strava'
import { appendPendingNoteMutation, buildSaveNoteMutation } from './lib/notesSync'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const b64 = (o: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
const ok = (d: unknown) => ({ ok: true, status: 200, headers: new Headers(), json: async () => d })
const fehler = (status: number) => ({ ok: false, status, headers: new Headers(), json: async () => ({}), text: async () => '' })
let c: HTMLDivElement, root: Root
let strava: () => unknown, lesen: () => unknown, schreiben: () => unknown

beforeEach(() => {
  clearToken(); loeseFehler('strava'); loeseFehler('versand'); localStorage.clear()
  localStorage.setItem('github_sync_token', 'kunst')
  localStorage.setItem('strava_tokens', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 4e9 }))
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  strava = () => ok([]); lesen = () => ok({ sha: 's', content: b64({}) }); schreiben = () => ok({ content: { sha: 't' } })
  vi.stubGlobal('fetch', vi.fn(async (u: string, i?: RequestInit) => u.includes('strava') ? strava() : i?.method === 'PUT' ? schreiben() : lesen()))
  c = document.body.appendChild(document.createElement('div')); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })
const warte = () => act(async () => { await new Promise(r => setTimeout(r, 40)) })
const start = async (ort = 'profil') => { window.history.replaceState(null, '', `/#/${ort}`); await act(async () => root.render(<App />)); await warte() }
const knopf = (t: string) => [...c.querySelectorAll('button')].find(b => b.textContent === t)
const tippe = async (t: string) => { await act(async () => knopf(t)!.click()) }

describe('Rückfrage', () => {
  it.each([['Trennen', 'Ja, trennen', isAuthenticated], ['Zugang entfernen', 'Ja, entfernen', hasToken]])('%s wirkt erst nach Bestätigung', async (name, ja, aktiv) => {
    await start()
    await tippe(name)
    expect(aktiv()).toBe(true)
    await tippe('Abbrechen')
    expect(aktiv()).toBe(true)
    expect(document.activeElement).toBe(knopf(name))
    await tippe(name)
    expect(document.activeElement).toBe(knopf('Abbrechen'))
    await tippe(ja)
    expect(aktiv()).toBe(false)
  })
})

describe('Fehler des automatischen Abgleichs', () => {
  const banner = () => [...c.querySelectorAll('.mc-hinweis')].map(x => x.textContent).join(' ')

  it('Strava scheitert: Banner, nach Erfolg wieder weg', async () => {
    strava = () => fehler(503)
    await start('heute')
    expect(banner()).toMatch(/Strava.*Fehler 503/)
    strava = () => ok([])
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) }); await warte()
    expect(banner()).not.toMatch(/Strava/)
  })

  it('widerrufene Strava-Verbindung wird auch beim nächsten Start genannt', async () => {
    localStorage.removeItem('strava_tokens'); localStorage.setItem(STRAVA_REAUTH_KEY, '1')
    await start('heute')
    expect(banner()).toMatch(/neu verbinden/)
  })

  it('nie verbunden: kein Hinweis', async () => {
    localStorage.removeItem('strava_tokens')
    await start('heute')
    expect(banner()).toBe('')
  })

  it('Plan vom Mac nicht ladbar und keine Kopie: Grund steht da', async () => {
    lesen = () => fehler(500)
    await start('heute')
    expect(banner()).toMatch(/Mac.*Fehler 500/)
  })

  it('Ausstehendes lässt sich nicht senden: Banner', async () => {
    appendPendingNoteMutation(buildSaveNoteMutation(1, 'kunst', 3))
    schreiben = () => fehler(502)
    await start('heute')
    expect(banner()).toMatch(/noch nicht.*Mac.*Fehler 502/)
  })

  it('manueller Abgleich zeigt keinen Rohtext', async () => {
    await start()
    lesen = () => { throw new TypeError('Load failed') }
    await tippe('Jetzt abgleichen'); await warte()
    expect(c.textContent).toContain('Keine Verbindung')
    expect(c.textContent).not.toMatch(/TypeError|Load failed/)
  })
})
