// T-351: Einstellungen aus der App — Warteschlange, Anzeige mit ausstehenden Werten, Rückmeldung vom Mac.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adoptSettings, currentAppSettings, mergeSettingsQueue, pendingSettings, queueSettings, statusOf } from './appSettings'
import { flushPendingSync, saveAppSettings } from './syncActions'
import * as githubSync from './githubSync'
import type { SyncData } from './githubSync'

const WERTE = { weight: 70, runs_per_week: 5, trips: [], roll_off: ['2026-03-02'], race_result: null, plan_event: 'e2' }
const view = (results: unknown[] = [], values: object = WERTE) => ({ values, limits: { weight: [40, 150] }, results })
const ergebnis = (id: string, ts: string, keys: string[], ok: boolean, reason?: string) => ({ id, ts, keys, ok, reason })

let remote: SyncData, pushes: number
let davor: ((d: SyncData) => SyncData) | null

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  remote = { settings: { a: 1 }, profile: view() }; pushes = 0; davor = null
  vi.spyOn(githubSync, 'hasToken').mockReturnValue(true)
  vi.spyOn(githubSync, 'fetchSync').mockImplementation(async () => ({ data: structuredClone(remote), sha: 's' }))
  vi.spyOn(githubSync, 'refreshIfOutdated').mockImplementation(async (data, sha) => ({ data, sha }))
  vi.spyOn(githubSync, 'pushSync').mockImplementation(async (data, _sha, rebuild) => {
    if (davor && rebuild) { remote = davor(remote); davor = null; data = rebuild(structuredClone(remote)) }
    remote = structuredClone(data); pushes++
  })
})

describe('Stand und Warteschlange', () => {
  it('hat ohne Stand vom Mac keine Werte und verkraftet Unlesbares', () => {
    expect(currentAppSettings().values).toBeNull()
    for (const kaputt of [undefined, null, 7, 'x', [], { values: null }]) {
      adoptSettings({ profile: kaputt, settingsMutations: kaputt })
      expect(currentAppSettings().values).toBeNull()
    }
    localStorage.setItem('pending_settings_mutations', '{kaputt')
    expect(pendingSettings()).toEqual([])
  })

  it('zeigt ausstehende Werte sofort und liefert einen stabilen Snapshot', () => {
    adoptSettings(remote)
    expect(queueSettings({ weight: 71.5 })).toBe(true)
    expect(currentAppSettings().values).toMatchObject({ weight: 71.5, runs_per_week: 5 })
    expect(currentAppSettings()).toBe(currentAppSettings())
  })

  it('führt Rollenwochen je Woche zusammen', () => {
    adoptSettings(remote)
    queueSettings({ roll_off: { '2026-03-09': true } })
    queueSettings({ roll_off: { '2026-03-02': false } })
    expect(currentAppSettings().values!.roll_off).toEqual(['2026-03-09'])
  })

  it('behält den letzten Stand, wenn sync.json keinen trägt', () => {
    adoptSettings(remote)
    adoptSettings({})
    expect(currentAppSettings().values).toMatchObject({ weight: 70 })
  })

  it('vergibt eindeutige Kennungen und steigende Zeitstempel', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_770_000_000_000)
    queueSettings({ weight: 71 }); queueSettings({ weight: 72 })
    const [a, b] = pendingSettings()
    expect(a.id).not.toBe(b.id)
    expect(b.ts > a.ts).toBe(true)
  })

  it('meldet einen vollen Gerätespeicher', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('voll', 'QuotaExceededError') })
    expect(await saveAppSettings({ weight: 71 })).toEqual({ stored: false, sent: false })
    expect(pushes).toBe(0)
  })
})

describe('Rückmeldung', () => {
  it('entfernt Verarbeitetes und zeigt den Ablehnungsgrund an den betroffenen Feldern', () => {
    queueSettings({ weight: 300 })
    const m = pendingSettings()[0]
    expect(statusOf(['weight'], currentAppSettings())).toEqual({ art: 'ungesendet' })
    adoptSettings({ profile: view([ergebnis(m.id, m.ts, ['weight'], false, 'Gewicht: Erlaubt sind 40 bis 150.')]) })
    expect(pendingSettings()).toEqual([])
    const stand = currentAppSettings()
    expect(stand.values).toMatchObject({ weight: 70 })
    expect(statusOf(['weight', 'age'], stand)).toEqual({ art: 'abgelehnt', grund: 'Gewicht: Erlaubt sind 40 bis 150.' })
    expect(statusOf(['age'], stand)).toBeNull()
  })

  it('eine spätere Übernahme löst die Ablehnung ab', () => {
    adoptSettings({ profile: view([
      ergebnis('a', '2026-03-01T10:00:00Z', ['weight'], false, 'Nein'), ergebnis('b', '2026-03-01T11:00:00Z', ['weight'], true)]) })
    expect(statusOf(['weight'], currentAppSettings())).toBeNull()
  })

  it('schließt Gesendetes ab, dessen Ergebnis aus der kurzen Liste gefallen ist', async () => {
    await saveAppSettings({ weight: 71 })
    const voll = Array.from({ length: 20 }, (_, i) => ergebnis(`r${i}`, `2099-01-01T10:00:${10 + i}Z`, ['age'], true))
    adoptSettings({ profile: view(voll) })
    expect(pendingSettings()).toEqual([])
  })

  it('behält nie Gesendetes trotz voller Ergebnisliste', () => {
    queueSettings({ weight: 71 })
    const voll = Array.from({ length: 20 }, (_, i) => ergebnis(`r${i}`, `2099-01-01T10:00:${10 + i}Z`, ['age'], true))
    expect(adoptSettings({ profile: view(voll) })).toHaveLength(1)
    expect(pendingSettings()).toHaveLength(1)
  })
})

describe('Senden', () => {
  it('schreibt nur die Warteschlange, ohne den lokalen Vermerk', async () => {
    adoptSettings(remote)
    expect(await saveAppSettings({ weight: 71 })).toEqual({ stored: true, sent: true })
    expect(remote.settings).toEqual({ a: 1 })
    expect(remote.settingsMutations).toEqual([{ id: expect.any(String), ts: expect.any(String), changes: { weight: 71 } }])
    expect(statusOf(['weight'], currentAppSettings())).toEqual({ art: 'gesendet' })
  })

  it('verliert bei gleichzeitigem Schreiben nichts und verdoppelt nichts', async () => {
    const fremd = { id: 'fremd', ts: '2026-03-01T10:00:00Z', changes: { age: 30 } }
    davor = d => ({ ...d, settingsMutations: [fremd] })
    await saveAppSettings({ weight: 71 })
    await saveAppSettings({ weight: 72 })
    expect(remote.settingsMutations!.map(m => m.changes)).toEqual([{ age: 30 }, { weight: 71 }, { weight: 72 }])
    expect(mergeSettingsQueue('kaputt', [])).toEqual([])
  })

  it('schickt vom Mac Verarbeitetes auch bei 409 nicht noch einmal', async () => {
    await saveAppSettings({ weight: 71 })
    const m = remote.settingsMutations![0]
    davor = d => ({ ...d, settingsMutations: undefined, profile: view([ergebnis(m.id, m.ts, ['weight'], true)]) })
    await saveAppSettings({ age: 31 })
    expect(remote.settingsMutations!.map(x => x.changes)).toEqual([{ age: 31 }])
  })

  it('ohne Netz bleibt die Änderung und geht beim nächsten Abgleich mit', async () => {
    vi.mocked(githubSync.pushSync).mockRejectedValueOnce(new Error('offline'))
    expect(await saveAppSettings({ weight: 71 })).toEqual({ stored: true, sent: false })
    expect(statusOf(['weight'], currentAppSettings())).toEqual({ art: 'ungesendet' })
    await flushPendingSync(structuredClone(remote), 's')
    expect(remote.settingsMutations).toHaveLength(1)
    expect(statusOf(['weight'], currentAppSettings())).toEqual({ art: 'gesendet' })
    await flushPendingSync(structuredClone(remote), 's')
    expect(pushes).toBe(1)
  })

  it('erkennt Angekommenes, auch wenn die Antwort beim Senden verloren ging', () => {
    queueSettings({ weight: 71 })
    adoptSettings({ profile: view(), settingsMutations: pendingSettings() })
    expect(statusOf(['weight'], currentAppSettings())).toEqual({ art: 'gesendet' })
  })

  it('ohne Token bleibt die Änderung ungesendet', async () => {
    vi.mocked(githubSync.hasToken).mockReturnValue(false)
    expect(await saveAppSettings({ weight: 71 })).toEqual({ stored: true, sent: false })
    expect(pendingSettings()).toHaveLength(1)
  })
})
