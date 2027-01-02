// T-366: Zustand des Hintergrundlaufs am Mac in Banner und Profil.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fakeIndexedDB } from './test/fakeIndexedDB'
import { macHinweis, parseMacLauf } from './lib/macLauf'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const JETZT = new Date('2027-04-20T12:00:00Z')
const vor = (stunden: number) => new Date(JETZT.getTime() - stunden * 3_600_000).toISOString()
const lauf = (x: any = {}) => ({ at: vor(1), okAt: vor(1), kind: 'ok', text: '', inApp: false, ...x })
const RENNEN = 'Das gewählte Rennen ist vorbei. Bitte in der App im Profil das nächste Rennen wählen oder eintragen.'
const STRAVA = 'Neue Läufe fehlen, Strava lehnt den Zugang ab. Bitte am Mac mit strava_login.py neu verbinden.'

describe('parseMacLauf', () => {
  it.each([undefined, null, 'x', [], {}, lauf({ at: 'x' }), lauf({ kind: 'neu' }), lauf({ text: 5 })])('verwirft Ungültiges: %j', v => {
    expect(parseMacLauf(v)).toBeNull()
  })
  it('liest Zeiten, ein fehlender Erfolg bleibt offen', () => {
    expect(parseMacLauf(lauf({ okAt: null }))).toMatchObject({ at: Date.parse(vor(1)), okAt: null })
  })
})

describe('macHinweis', () => {
  const text = (x: any) => macHinweis(parseMacLauf(lauf(x)), JETZT.getTime())
  it('schweigt ohne Meldung und solange alles läuft, bis 30 Stunden', () => {
    expect(macHinweis(null, JETZT.getTime())).toBeNull()
    expect(text({})).toBeNull()
    expect(text({ at: vor(30), okAt: vor(30) })).toBeNull()
  })
  it('nennt nach mehr als 30 Stunden den letzten Lauf', () => {
    expect(text({ at: vor(31), okAt: vor(31) })!.zeilen).toEqual([expect.stringMatching(/^Der Mac hat zuletzt am 19\. Apr.*gerechnet/)])
  })
  it('nennt bei einer Blockade Grund und Weg', () => {
    const h = text({ kind: 'blocked', text: RENNEN, inApp: true })!
    expect(h.zeilen).toEqual([`Der Plan wird nicht aktualisiert. ${RENNEN}`])
    expect(h.zumProfil).toBe(true)
  })
  it('nennt bei Blockade und Stille beides', () => {
    expect(text({ kind: 'blocked', text: RENNEN, at: vor(40), okAt: vor(99) })!.zeilen[1]).toMatch(/^Der Mac hat sich zuletzt am 18\. Apr.*gemeldet/)
  })
  it('zeigt eine abgelehnte Strava-Anmeldung ohne Knopf', () => {
    expect(text({ kind: 'strava', text: STRAVA })).toEqual({ zeilen: [STRAVA], zumProfil: false })
  })
})

describe('in der App', () => {
  let c: HTMLDivElement, root: Root, remote: any, netz: boolean
  const warte = () => act(async () => { await new Promise(r => setTimeout(r, 40)) })
  const enc = (o: any) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
  const banner = () => c.querySelector('.mc-hinweis-mac')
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
    vi.stubGlobal('indexedDB', fakeIndexedDB().indexedDB)
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(JETZT)
    window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any
    remote = {}; netz = true
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (!netz) throw new TypeError('Failed to fetch')
      return { ok: true, status: 200, json: async () => ({ content: enc(remote), sha: 's1' }) }
    }))
    c = document.body.appendChild(document.createElement('div')); root = createRoot(c)
  })
  afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

  it('Rennen vorbei: Banner mit Knopf ins Profil, dort ohne Knopf', async () => {
    remote = { runner: lauf({ kind: 'blocked', text: RENNEN, inApp: true }) }
    await start()
    expect(banner()!.textContent).toContain('Rennen ist vorbei')
    await act(async () => { banner()!.querySelector('button')!.click() })
    await warte()
    expect(window.location.hash).toBe('#/profil')
    expect(banner()!.textContent).toContain('Rennen ist vorbei')
    expect(banner()!.querySelector('button')).toBeNull()
  })

  it('alles in Ordnung: kein Banner, nur die Zeile im Profil', async () => {
    remote = { runner: lauf() }
    await start('#/profil')
    expect(banner()).toBeNull()
    expect(c.textContent).toMatch(/Mac zuletzt gemeldet: 20\. Apr/)
  })

  it('ohne Meldung vom Mac ändert sich nichts', async () => {
    await start('#/profil')
    expect(banner()).toBeNull()
    expect(c.textContent).not.toContain('zuletzt gemeldet')
  })

  it('Offline zählt das Alter bis zum letzten Laden; die Blockade steht auch in der Kopie', async () => {
    remote = { runner: lauf() }
    await start(); netz = false; vi.setSystemTime(new Date(JETZT.getTime() + 72 * 3_600_000)); await start()
    expect(banner()).toBeNull()
    netz = true; remote = { runner: lauf({ kind: 'blocked', text: RENNEN, inApp: true, at: vor(-72) }) }
    await start(); netz = false; await start()
    expect(banner()!.textContent).toContain('Rennen ist vorbei')
  })
})
