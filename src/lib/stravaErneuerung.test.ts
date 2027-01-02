// @vitest-environment jsdom
// Strava-Anmeldung: genau eine Erneuerung zugleich (Refresh-Token rotiert), Zeitgrenze für alle Aufrufe.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTokens, exchangeCode, fetchActivityLaps, fetchActivityStreams, getValidToken, loadTokens, STRAVA_REAUTH_KEY, syncActivities } from './strava'

const jetzt = () => Math.floor(Date.now() / 1000)
const alt = { access_token: 'alt', refresh_token: 'r1', expires_at: 1 }
const neu = () => ({ access_token: 'neu', refresh_token: 'r2', expires_at: jetzt() + 3600 })
const setze = (t: object) => localStorage.setItem('strava_tokens', JSON.stringify(t))
const ok = (d: unknown) => ({ ok: true, status: 200, json: async () => d })
const setzeLocks = (l: unknown) => Object.defineProperty(navigator, 'locks', { value: l, configurable: true })

beforeEach(() => { localStorage.clear(); setze(alt) })
afterEach(() => { setzeLocks(undefined); vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear() })

describe('Erneuerung der Anmeldung', () => {
  it('gleichzeitige Aufrufer lösen nur eine Erneuerung aus und bekommen alle das neue Token', async () => {
    const f = vi.fn(async () => ok(neu())); vi.stubGlobal('fetch', f)
    expect(await Promise.all([getValidToken(), getValidToken(), getValidToken()])).toEqual(['neu', 'neu', 'neu'])
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('nach einem Fehlschlag startet der nächste Aufruf eine neue Erneuerung', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(ok(neu())); vi.stubGlobal('fetch', f)
    expect(await Promise.all([getValidToken(), getValidToken()])).toEqual([null, null])
    expect(await getValidToken()).toBe('neu')
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('hat ein anderer Tab erneuert, während wir auf die Sperre warten, entfällt die eigene Anfrage', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    setzeLocks({ request: async (_n: string, _o: object, cb: () => unknown) => { setze(neu()); return cb() } })
    expect(await getValidToken()).toBe('neu')
    expect(f).not.toHaveBeenCalled()
  })

  it('Sperre nicht zu bekommen: kein eigener Versuch, Anmeldung bleibt', async () => {
    vi.useFakeTimers()
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    setzeLocks({ request: (_n: string, o: { signal: AbortSignal }) => new Promise((_, r) => o.signal.addEventListener('abort', () => r(o.signal.reason))) })
    const p = getValidToken()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await p).toBeNull()
    expect(f).not.toHaveBeenCalled()
    expect(loadTokens()?.refresh_token).toBe('r1')
  })

  it('400, aber inzwischen liegen neue Tokens vor: nicht löschen, neue verwenden', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { setze(neu()); return { ok: false, status: 400 } }))
    expect(await getValidToken()).toBe('neu')
    expect(localStorage.getItem(STRAVA_REAUTH_KEY)).toBeNull()
  })

  it('Trennen während der Erneuerung meldet nicht wieder an', async () => {
    let antworte!: (r: unknown) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise(r => { antworte = r })))
    const p = getValidToken()
    await vi.waitFor(() => expect(antworte).toBeTypeOf('function'))
    clearTokens()
    antworte(ok(neu()))
    expect(await p).toBeNull()
    expect(loadTokens()).toBeNull()
  })
})

describe('Zeitgrenze', () => {
  const haengend = () => vi.fn((_u: string, i?: RequestInit) => new Promise((_, r) => i?.signal?.addEventListener('abort', () => r(i.signal!.reason))))
  // jsdom: AbortSignal.timeout läuft nicht über die falsche Uhr, deshalb der Weg für ältere iPhones.
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('AbortSignal', Object.assign(class {}, { timeout: undefined })) })

  it.each([
    ['Aktivitätsliste', () => syncActivities(52)],
    ['Verlauf', () => fetchActivityStreams(7)],
    ['Runden', () => fetchActivityLaps(7)],
    ['Anmeldung', () => exchangeCode('c')],
  ])('%s bricht ab statt zu hängen', async (_n, rufe) => {
    setze(neu()); vi.stubGlobal('fetch', haengend())
    const p = rufe().then(() => 'fertig', () => 'abgebrochen')
    await vi.advanceTimersByTimeAsync(31_000)
    expect(await Promise.race([p, Promise.resolve('hängt').then(x => x)])).toBe('abgebrochen')
  })

  it('hängende Erneuerung endet und lässt die Anmeldung stehen', async () => {
    vi.stubGlobal('fetch', haengend())
    const p = getValidToken()
    await vi.advanceTimersByTimeAsync(31_000)
    expect(await Promise.race([p, new Promise(r => { setTimeout(r, 1, 'hängt'); void vi.advanceTimersByTimeAsync(2) })])).toBeNull()
    expect(loadTokens()?.refresh_token).toBe('r1')
  })
})
