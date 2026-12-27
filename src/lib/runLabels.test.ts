// T-348: Korrekturen — Warteschlange, Übernahme des Desktop-Stands, Senden ohne Verlust.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adoptRunLabels, currentRunLabels, isRunLabelPending, mergeRunLabelQueue, pendingRunLabels, queueRunLabel } from './runLabels'
import { activeLabel, labelText, notATestIds, withoutLabelledTests, type RunLabelMutation } from './strava/labels'
import { flushPendingSync, saveRunLabel } from './syncActions'
import * as githubSync from './githubSync'
import type { SyncData } from './githubSync'
import { testVdotAnchors, vdotAt } from './vdotAt'

const T0 = '2026-03-01T10:00:00.000Z', T1 = '2026-03-01T11:00:00.000Z'
const mut = (id: number, art: RunLabelMutation['art'], ts: string): RunLabelMutation => ({ type: 'set', activity_id: id, art, ts })

let remote: SyncData
let pushes: number
let davor: ((d: SyncData) => SyncData) | null

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  remote = { settings: { a: 1 } }; pushes = 0; davor = null
  vi.spyOn(githubSync, 'hasToken').mockReturnValue(true)
  vi.spyOn(githubSync, 'fetchSync').mockImplementation(async () => ({ data: structuredClone(remote), sha: 's' }))
  vi.spyOn(githubSync, 'refreshIfOutdated').mockImplementation(async (data, sha) => ({ data, sha }))
  vi.spyOn(githubSync, 'pushSync').mockImplementation(async (data, _sha, rebuild) => {
    if (davor && rebuild) { remote = davor(remote); davor = null; data = rebuild(structuredClone(remote)) }
    remote = structuredClone(data); pushes++
  })
})

describe('Warteschlange', () => {
  it('gilt sofort, ersetzt ältere Einträge und ist rücknehmbar', () => {
    expect(queueRunLabel(1, 'strides', { anzahl: 6 })).toBe(true)
    queueRunLabel(1, 'intervalle', { anzahl: 5 })
    expect(pendingRunLabels()).toHaveLength(1)
    expect(labelText(activeLabel(currentRunLabels(), 1)!)).toBe('Intervalle, 5 Belastungen')
    queueRunLabel(1, null)
    expect(activeLabel(currentRunLabels(), 1)).toBeNull()
    expect(isRunLabelPending(1)).toBe(true)
    expect(currentRunLabels()).toBe(currentRunLabels())   // stabiler Snapshot für React
  })
  it('schlägt einen Eintrag von einem Gerät mit vorgehender Uhr', () => {
    adoptRunLabels({ runLabels: { 1: { art: 'test', ts: '2099-01-01T00:00:00.000Z' } } })
    queueRunLabel(1, 'locker')
    expect(currentRunLabels()['1'].art).toBe('locker')
  })
  it('meldet vollen Speicher und lehnt ungültige Anzahl ab', () => {
    expect(queueRunLabel(1, 'strides', { anzahl: 0 })).toBe(false)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('voll', 'QuotaExceededError') })
    expect(queueRunLabel(1, 'locker')).toBe(false)
  })
  it('nimmt Länge und entfernte Blöcke auf, lehnt Unplausibles ab', () => {
    const ohne = [{ start: 1220, dauer: 200 }]
    expect(queueRunLabel(1, 'intervalle', { anzahl: 5, laenge_m: 800, ohne })).toBe(true)
    expect(pendingRunLabels()[0]).toMatchObject({ type: 'set', activity_id: 1, art: 'intervalle', anzahl: 5, laenge_m: 800, ohne })
    expect(labelText(activeLabel(currentRunLabels(), 1)!)).toBe('Intervalle, 5 Belastungen à 800 m, 1 Block entfernt')
    expect(queueRunLabel(1, 'intervalle', { laenge_m: 8 })).toBe(false)
    expect(queueRunLabel(1, 'intervalle', { laenge_m: 800, laenge_s: 180 })).toBe(false)
    expect(currentRunLabels()['1'].laenge_m).toBe(800)
    expect(queueRunLabel(1, 'schwelle', { laenge_s: 1230 })).toBe(true)
    expect(labelText(activeLabel(currentRunLabels(), 1)!)).toBe('Schwelle, je 20:30 min')
  })
  it('Testeintrag aus einer Korrektur gilt nur mit genau dieser Korrektur', () => {
    const tests = { 1: { korrektur: { 1: T0 }, date: '2026-03-04' }, 2: { vdot: 45, date: '2026-01-07' } }
    const mit = { 1: { art: 'test' as const, ts: T0 } }
    expect(withoutLabelledTests(tests, mit)).toBe(tests)
    for (const l of [{}, { 1: { art: null, ts: T1 } }, { 1: { art: 'test', laenge_m: 5000, ts: T1 } }] as Parameters<typeof withoutLabelledTests>[1][]) {
      expect(Object.keys(withoutLabelledTests(tests, l)!)).toEqual(['2'])
    }
  })
  it('verdeckt den automatischen Test derselben Woche, bis die Korrektur entfällt; der VDOT-Anker folgt', () => {
    const auto = { vdot: 52.4, reliable: true, text: '', date: '2026-09-09', applied: true, appliedVdot: 52.4 }
    const anderer = { ...auto, vdot: 51.8, appliedVdot: 51.8, date: '2026-09-13', korrektur: { 1: null } }
    const tests = { 1: auto, 2: anderer, race: { ...auto, date: '2026-09-10' } }
    expect(Object.keys(withoutLabelledTests(tests, { 1: { art: 'locker', ts: T0 } })!)).toEqual(['2', 'race'])
    expect(Object.keys(withoutLabelledTests(tests, { 1: { art: 'strides', ts: T1 } })!)).toEqual(['2', 'race'])
    expect(Object.keys(withoutLabelledTests(tests, { 1: { art: null, ts: T1 } })!)).toEqual(['1', 'race'])
    const mark = { 1: auto, 2: { ...anderer, korrektur: { 2: T0 } } }
    const anker = (labels: Parameters<typeof withoutLabelledTests>[1]) =>
      vdotAt('2026-10-01', testVdotAnchors(withoutLabelledTests(mark, labels)), 45)
    expect(anker({ 2: { art: 'test', ts: T0 } })).toBe(51.8)
    expect(anker({ 2: { art: 'test', laenge_m: 3000, ts: T1 } })).toBe(52.4)
    expect(anker({ 2: { art: null, ts: T1 } })).toBe(52.4)
  })
  it('mischt fremde Einträge ohne Verlust', () => {
    const r = [mut(1, 'test', T1), mut(2, 'locker', T0)]
    expect(mergeRunLabelQueue(r, [mut(1, 'strides', T0)])).toEqual(r)
    expect(mergeRunLabelQueue(r, [mut(2, 'strides', T1)])).toEqual([r[0], mut(2, 'strides', T1)])
    expect(mergeRunLabelQueue('kaputt', [mut(2, 'strides', T1)])).toHaveLength(1)
    expect(mergeRunLabelQueue(r, r)).toEqual(r)
  })
})

describe('Senden und Übernehmen', () => {
  it('bleibt ausstehend, bis der Desktop übernimmt', async () => {
    expect(await saveRunLabel(1, 'strides', { anzahl: 4 })).toEqual({ stored: true, sent: true })
    expect(remote.runLabelMutations).toHaveLength(1)
    expect(remote.settings).toEqual({ a: 1 })
    expect(isRunLabelPending(1)).toBe(true)
    const { art, anzahl, ts } = remote.runLabelMutations![0]
    remote = { ...remote, runLabels: { 1: { art, anzahl, ts } }, runLabelMutations: [] }
    await flushPendingSync(remote, 's')
    expect(isRunLabelPending(1)).toBe(false)
    expect(currentRunLabels()['1'].anzahl).toBe(4)
    expect(pushes).toBe(1)
  })
  it('sendet offline Eingegebenes beim nächsten Flush genau einmal', async () => {
    vi.mocked(githubSync.fetchSync).mockRejectedValueOnce(new Error('offline'))
    expect(await saveRunLabel(1, 'locker')).toEqual({ stored: true, sent: false })
    await flushPendingSync(remote, 's')
    expect(remote.runLabelMutations).toHaveLength(1)
    await flushPendingSync(remote, 's')
    expect(pushes).toBe(1)
  })
  it('behält beim Konflikt, was der Desktop inzwischen geschrieben hat', async () => {
    davor = d => ({ ...d, runLabels: { 9: { art: 'test', ts: T0 } }, runLabelMutations: [mut(8, 'locker', T0)] })
    await saveRunLabel(1, 'locker')
    expect(remote.runLabels).toHaveProperty('9')
    expect(remote.runLabelMutations!.map(m => m.activity_id)).toEqual([8, 1])
  })
  it('ein neuerer Desktop-Stand erledigt die eigene ältere Änderung', () => {
    queueRunLabel(1, 'strides', { anzahl: 4 })
    adoptRunLabels({ runLabels: { 1: { art: null, ts: '2099-01-01T00:00:00.000Z' } } })
    expect(pendingRunLabels()).toEqual([])
    expect(activeLabel(currentRunLabels(), 1)).toBeNull()
  })
})

it('anders gekennzeichnete Läufe sind kein Testlauf', () => {
  const labels = { 1: { art: 'locker' as const, ts: T0 }, 2: { art: 'test' as const, ts: T0 }, 3: { art: null, ts: T0 } }
  expect([...notATestIds(labels)]).toEqual(['1'])
  expect(withoutLabelledTests({ 1: 'a', 2: 'b', 3: 'c' }, labels)).toEqual({ 2: 'b', 3: 'c' })
})

describe('Beschädigter oder voller Speicher', () => {
  it('ungültige Einträge der Warteschlange stören weder Anzeige noch Speichern', () => {
    localStorage.setItem('pending_run_label_mutations', JSON.stringify([null, 'x', { art: 'test' }, mut(5, 'locker', T0)]))
    expect(pendingRunLabels().map(m => m.activity_id)).toEqual([5])
    expect(isRunLabelPending(5)).toBe(true)
    expect(queueRunLabel(1, 'strides')).toBe(true)
    expect(adoptRunLabels({}).map(m => m.activity_id)).toEqual([5, 1])
  })
  it('behält eigene Einträge, solange der übernommene Stand nicht gespeichert ist', () => {
    queueRunLabel(1, 'strides')
    const { art, ts } = pendingRunLabels()[0]
    const echt = Storage.prototype.setItem
    const voll = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'run_labels') throw new DOMException('voll', 'QuotaExceededError')
      echt.call(this, k, v)
    })
    adoptRunLabels({ runLabels: { 1: { art, ts } } })
    expect(currentRunLabels()['1'].art).toBe('strides')
    voll.mockRestore()
    adoptRunLabels({ runLabels: { 1: { art, ts } } })
    expect(pendingRunLabels()).toEqual([])
    expect(currentRunLabels()['1'].art).toBe('strides')
  })
})
