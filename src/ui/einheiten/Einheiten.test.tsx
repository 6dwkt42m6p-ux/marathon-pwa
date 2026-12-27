// T-348: Liste mit Filter, Auswertung in einem Satz, Korrektur mit Rücknahme, Notiz (erfundene Werte).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Einheiten from './Einheiten'
import RunDetail from '../../components/RunDetail'
import { analyzeRun } from '../../lib/vdot'
import { parseAllActivities, getCachedActivities } from '../../lib/strava'
import { _cacheStream } from '../../lib/strava/cache'
import { currentRunLabels, pendingRunLabels } from '../../lib/runLabels'
import { withoutOtherKinds } from '../../lib/strava/labels'
import { parseHash, type Route } from '../shell/route'
import type { BereichProps } from '../shell/types'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const sync = vi.hoisted(() => ({ plan: null as any, data: null as any }))
vi.mock('../../hooks/useSyncData', () => ({ useSyncData: () => ({ data: sync.data, plan: sync.plan, loading: false, setWeekMap: () => {} }) }))

const SOLL = { kind: 'intervals', reps: 5, rep_m: 1000, rep_sec: null, target_pace_sec: 255, zone: 'I', rest_sec: 120 }
const s = (tag: string, km: number, extra = {}) => ({ tag, original_tag: tag, typ: 'Easy', km, vorgabe: '@ 5:50 /km', dauer: '60 min', hinweis: '', ...extra })
const PLAN = { generatedAt: '2030-06-14T06:00:00Z', vdot: 45, weeks: [
  { week: 3, week_nr: 3, week_start: '2030-06-10', phase: 'Aufbau', planned_km: 30, sessions: [s('Di', 11, { typ: 'Speed', vorgabe: '5×1000 m', struktur_daten: SOLL }), s('Do', 8)] }] }

const aktivitaet = (id: number, tag: string, km: number, extra = {}) => ({
  id, name: `Testrunde ${id}`, type: 'Run', sport_type: 'Run', start_date: `${tag}T06:00:00Z`, start_date_local: `${tag}T08:00:00Z`,
  distance: km * 1000, moving_time: km * 340, total_elevation_gain: 40, average_heartrate: 145, max_heartrate: 172, average_speed: 1000 / 340, workout_type: 0, ...extra,
})
const ACTS = [
  aktivitaet(11, '2030-06-13', 8), aktivitaet(12, '2030-06-11', 11),
  aktivitaet(13, '2030-06-08', 40, { type: 'Ride', sport_type: 'Ride', moving_time: 5400, average_speed: 7.4 }),
  aktivitaet(14, '2030-06-01', 14, { type: 'Hike', sport_type: 'Hike', moving_time: 14400, total_elevation_gain: 900 }),
]

/** n schnelle Kilometer mit Trabpausen, davor und danach locker. */
function verlauf(n: number, schnell = 1000 / 255) {
  const t = { time: [0], velocity_smooth: [2.9], heartrate: [130], distance: [0] }
  const lauf = (sek: number, v: number, hr: number) => { for (let i = 0; i < sek; i++) {
    t.time.push(t.time.at(-1)! + 1); t.velocity_smooth.push(v); t.heartrate.push(hr + i % 3); t.distance.push(t.distance.at(-1)! + v)
  } }
  lauf(900, 2.9, 138)
  for (let i = 0; i < n; i++) { lauf(255, schnell, 170); lauf(120, 2.2, 150) }
  lauf(600, 2.8, 142)
  return t
}

let c: HTMLDivElement, root: Root
function Rahmen({ start }: { start: string }) {
  const [route, setRoute] = useState<Route>(() => parseHash(start))
  const props = {
    settings: { raceDate1: '2030-10-13', raceDate2: '', maxHr: 190, restHr: 60 }, activitiesVersion: 0, effectiveVdot: 45, syncedFtp: null, syncedThreshold: null,
    route, gehe: (r: Route) => setRoute(r), schliesse: () => setRoute({ bereich: 'einheiten' }),
  } as unknown as BereichProps
  return <Einheiten {...props} />
}
const zeige = (start = '#/einheiten') => act(async () => root.render(<Rahmen start={start} />))
const knopf = (name: string) => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === name || b.getAttribute('aria-label') === name)!
const klick = (name: string) => act(async () => { knopf(name).click() })
const tippe = (name: string, wert: string) => act(async () => {
  const feld = document.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(feld, wert)
  feld.dispatchEvent(new Event('input', { bubbles: true }))
})
const titel = () => [...c.querySelectorAll('.mc-eintrag-titel')].map(x => x.textContent)
const auswertung = async (id: number) => { await zeige(`#/einheiten/${id}`); await klick('Auswertung') }
const ergebnis = () => c.querySelector('.mc-ergebnis')!.textContent

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2030-06-14T12:00:00'))
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any
  localStorage.clear()
  localStorage.setItem('strava_activities', JSON.stringify(ACTS))
  sync.plan = PLAN; sync.data = null
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers() })

describe('Einheiten: Liste', () => {
  it('zeigt alle Aktivitäten, neueste zuerst, und filtert nach Sportart', async () => {
    await zeige()
    expect(titel()).toHaveLength(4)
    expect(titel().slice(2)).toEqual(['Testrunde 13', 'Testrunde 14'])
    expect(c.textContent).toContain('19 km Laufen')
    await klick('Rad')
    expect(titel()).toEqual(['Testrunde 13'])
    await klick('Berg')
    expect(titel()).toEqual(['Testrunde 14'])
    expect(c.textContent).toContain('Wandern in den letzten 52 Wochen')
    expect(c.textContent).toContain('900')
  })
  it('öffnet das Detail per Adresse, unbekannte Nummer mit Hinweis', async () => {
    await zeige('#/einheiten/14')
    expect(c.querySelector('[role=dialog]')!.textContent).toContain('Gewandert')
    await act(async () => root.render(<Rahmen key="neu" start="#/einheiten/999" />))
    expect(c.textContent).toContain('Diese Einheit ist auf diesem Gerät nicht gespeichert.')
  })
  it('ohne Aktivitäten führt sie zum Profil', async () => {
    localStorage.removeItem('strava_activities')
    await zeige()
    expect(c.textContent).toContain('Verbinde Strava im Profil')
  })
})

describe('Einheiten: Auswertung', () => {
  it('ohne Verlauf: noch nicht ausgewertet, Korrektur trotzdem möglich', async () => {
    await auswertung(12)
    expect(ergebnis()).toContain('Noch nicht ausgewertet')
    expect(knopf('Verlauf laden und auswerten')).toBeTruthy()
    expect(knopf('Stimmt nicht? Korrigieren')).toBeTruthy()
  })
  it('gefunden: Satz, Belege und jede Belastung', async () => {
    _cacheStream(12, verlauf(5))
    await auswertung(12)
    expect(ergebnis()).toContain('Gefunden5 von 5 geplanten Belastungen.')
    expect(ergebnis()).toContain('Im Schnitt')
    expect(c.querySelectorAll('.mc-belastungen tbody tr')).toHaveLength(5)
    for (const t of ['Ausführung', 'Einteilung', 'Zeit in den Pulszonen', 'Messdaten']) expect(c.textContent).toContain(t)
    expect(c.textContent).not.toMatch(/\bPace\b|\bHF\b|\bTSB\b|undefined|NaN/)
  })
  it('Korrektur wirkt sofort, ist ausstehend und lässt sich zurücknehmen', async () => {
    _cacheStream(12, verlauf(5))
    await auswertung(12)
    await klick('Stimmt nicht? Korrigieren')
    await klick('Intervalle')
    await klick('Eine weniger')
    await klick('Speichern')
    expect(currentRunLabels()['12']).toMatchObject({ art: 'intervalle', anzahl: 4 })
    expect(ergebnis()).toContain('Von dir korrigiert4 von 5 geplanten Belastungen.')
    expect(c.textContent).toContain('Ausstehend')
    expect(c.textContent).toContain('Korrigiert: Intervalle, 4 Belastungen')
    await klick('Automatik verwenden')
    expect(pendingRunLabels()).toHaveLength(1)
    expect(currentRunLabels()['12'].art).toBeNull()
    expect(ergebnis()).toContain('Gefunden5 von 5')
  })
  it('Block entfernen: Anzahl folgt, Ergebnis ohne ihn, wieder aufnehmen stellt alles her', async () => {
    _cacheStream(12, verlauf(5))
    await auswertung(12)
    const vorher = ergebnis()
    await klick('Stimmt nicht? Korrigieren')
    await klick('Intervalle')
    const entfernen = [...document.querySelectorAll('button')].filter(b => b.textContent === 'Entfernen')
    expect(entfernen).toHaveLength(5)
    await act(async () => entfernen[1].click())
    await klick('Speichern')
    const l = currentRunLabels()['12']
    expect(l).toMatchObject({ art: 'intervalle', anzahl: 4 })
    expect(l.ohne).toHaveLength(1)
    expect(Math.abs(l.ohne![0].start - 1275)).toBeLessThan(20)
    expect(ergebnis()).toContain('4 von 5 geplanten Belastungen')
    await klick('Korrektur ändern')
    await klick('Wieder aufnehmen')
    await klick('Speichern')
    expect(currentRunLabels()['12'].ohne).toBeUndefined()
    expect(ergebnis()).toContain('5 von 5 geplanten Belastungen')
    await klick('Automatik verwenden')
    expect(ergebnis()).toBe(vorher)
  })
  it('Länge: Meter oder Zeit, unplausible Werte werden erklärt, Artwechsel setzt zurück', async () => {
    _cacheStream(12, verlauf(5))
    await auswertung(12)
    await klick('Stimmt nicht? Korrigieren')
    await klick('Intervalle')
    await tippe('Länge in Metern', '20')
    await klick('Speichern')
    expect(c.querySelector('[role=alert]')!.textContent).toContain('zwischen 100 und 10.000 m')
    expect(currentRunLabels()['12']).toBeUndefined()
    await klick('Zeit')
    await tippe('Minuten', '4'); await tippe('Sekunden', '15')
    await klick('Speichern')
    expect(currentRunLabels()['12']).toMatchObject({ art: 'intervalle', laenge_s: 255 })
    expect(ergebnis()).toContain('5 von 5 geplanten Belastungen')
    await klick('Korrektur ändern')
    await klick('Testlauf')
    expect(knopf('Zeit')).toBeUndefined()
    expect(c.textContent).toContain('nur, wenn der Desktop den Lauf als Test bestätigt')
    await klick('Speichern')
    expect(currentRunLabels()['12']).toEqual({ art: 'test', ts: expect.any(String) })
  })
  it('auch ein Testlauf lässt sich korrigieren', async () => {
    sync.data = { testRuns: { 12: { vdot: 45, reliable: true, text: 'Test 10 km' } } }
    await auswertung(12)
    expect(knopf('Stimmt nicht? Korrigieren')).toBeTruthy()
  })
  it('Runden widersprechen dem Ergebnis nicht', async () => {
    localStorage.setItem('strava_activities', JSON.stringify(ACTS.map(a => a.id === 12 ? { ...a, workout_type: 3 } : a)))
    _cacheStream(12, verlauf(5))
    const runden = [[2.61, 2.9], ...Array.from({ length: 5 }, () => [[1, 1000 / 255], [0.264, 2.2]]).flat(), [1.68, 2.8]]
    localStorage.setItem('_strava_laps_12', JSON.stringify(runden.map(([km, v], i) => ({
      lap_index: i + 1, average_speed: v, distance: km * 1000, moving_time: km * 1000 / v, average_heartrate: 150 }))))
    await auswertung(12)
    await klick('Runden laden')
    const zeilen = [...c.querySelectorAll('table')].at(-1)!.querySelectorAll('tbody tr')
    expect([...zeilen].map(z => z.querySelector('td')!.firstChild!.textContent)).toEqual(
      ['Einlaufen', ...Array.from({ length: 5 }, () => ['Belastung', 'Pause']).flat(), 'Auslaufen'])
    expect(c.textContent).not.toContain('Intervalltempo laut Plan')
    expect(c.textContent!.match(/Vorgabe 4:15/g)).toHaveLength(1)
    expect(c.textContent).not.toContain('Plangemäß trainiert')
  })
  const mitRunden = (id: number, runden: [number, number][], extra = {}) => {
    localStorage.setItem('strava_activities', JSON.stringify(ACTS.map(a => a.id === id ? { ...a, workout_type: 3, ...extra } : a)))
    localStorage.setItem(`_strava_laps_${id}`, JSON.stringify(runden.map(([km, v], i) => ({
      lap_index: i + 1, average_speed: v, distance: km * 1000, moving_time: km * 1000 / v, average_heartrate: 150 }))))
  }
  const INTERVALLE: [number, number][] = [[2.6, 2.9], ...Array.from({ length: 5 }, () => [[1, 1000 / 255], [0.3, 2.2]] as [number, number][]).flat(), [1.7, 2.8]]
  it('Runden ohne Plan und ohne Verlauf: Rollen, Ziel und Bewertung wie in der bisherigen Ansicht', async () => {
    mitRunden(11, INTERVALLE)
    await auswertung(11)
    await klick('Runden laden')
    const t = c.textContent!
    for (const x of ['Einlaufen: 2,6 km', 'Auslaufen: 1,7 km', 'Pausen locker genug', '5 Belastungen, Ziel ', 'Zieltempo']) expect(t).toContain(x)
    expect(t).not.toMatch(/\bPace\b|\bHF\b|undefined|NaN/)
  })
  it.each([['Lockerer Lauf', 'locker'], ['Strides', 'strides'], ['Schwelle', 'schwelle'], ['Testlauf', 'test']])(
    'nach der Korrektur „%s“ beschreibt kein Text mehr die Automatik', async (name, art) => {
      mitRunden(12, INTERVALLE, { average_speed: 1000 / 262, moving_time: 11 * 262 })
      _cacheStream(12, verlauf(5))
      await auswertung(12)
      await klick('Runden laden')
      await klick('Stimmt nicht? Korrigieren')
      await klick(name)
      await klick('Speichern')
      expect(currentRunLabels()['12'].art).toBe(art)
      const t = c.textContent!
      expect(ergebnis()).toContain('Von dir korrigiert')
      expect(t).not.toMatch(/Qualitätseinheit|Tempo korrekt|Durchschnitt locker|erkannt|Automatische Erkennung|verfehlt|zählt nicht|Schnellstes passendes|Intervalle? enthalten|Zone korrekt|Kurze Einheit|undefined|NaN/)
      expect(t).not.toMatch(/Belastungen, (Ziel|Vorgabe)|Zieltempo erreicht/)
      if (art === 'locker') expect(t).not.toContain('mischt Einlaufen')
    })
  it('nur die Art bestätigt: keine Anzahl gespeichert, Satz und Zeilen widersprechen sich nicht', async () => {
    _cacheStream(12, verlauf(3, 1000 / 290))
    await auswertung(12)
    if (!knopf('Speichern')) await klick('Stimmt nicht? Korrigieren')
    await klick('Intervalle')
    expect(c.textContent).toMatch(/Vorschlag/)
    await klick('Speichern')
    expect(currentRunLabels()['12']).toEqual({ art: 'intervalle', ts: expect.any(String) })
    expect(ergebnis()).toContain('Intervalle wie geplant, im Verlauf keine Belastung gefunden')
    expect(c.textContent).not.toMatch(/verfehlt|zählt nicht|5 von 5/)
  })
  it('vorgeschlagene Anzahl gilt erst nach „übernehmen“', async () => {
    _cacheStream(12, verlauf(5))
    await auswertung(12)
    await klick('Stimmt nicht? Korrigieren')
    await klick('Intervalle')
    await klick('5 übernehmen')
    await klick('Speichern')
    expect(currentRunLabels()['12']).toMatchObject({ art: 'intervalle', anzahl: 5 })
  })
  it('Tastaturfokus: beim Öffnen ins Feld, danach zurück auf die Schaltfläche', async () => {
    _cacheStream(12, verlauf(5))
    await auswertung(12)
    await klick('Stimmt nicht? Korrigieren')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Einheit korrigieren')
    await klick('Abbrechen')
    expect(document.activeElement).toBe(knopf('Stimmt nicht? Korrigieren'))
    await klick('Stimmt nicht? Korrigieren')
    await klick('Lockerer Lauf')
    await klick('Speichern')
    expect(document.activeElement).toBe(knopf('Korrektur ändern'))
    await klick('Automatik verwenden')
    expect(document.activeElement).toBe(knopf('Stimmt nicht? Korrigieren'))
  })
  it('ohne Strecke (Laufband): kein Tempo statt einer erfundenen Bewertung', async () => {
    localStorage.setItem('strava_activities', JSON.stringify(ACTS.map(a => a.id === 11 ? { ...a, distance: 0, average_speed: 0 } : a)))
    await auswertung(11)
    const t = c.querySelector('[role=dialog]')!.textContent!
    expect(t).toContain('Kein Tempo')
    expect(t).not.toMatch(/Qualitätseinheit|Intervall|je km|NaN|Infinity/)
  })
  it('unsicher bietet die Korrektur gleich an', async () => {
    const v = verlauf(5)
    _cacheStream(12, { ...v, velocity_smooth: v.velocity_smooth.map(() => 2.9), distance: undefined } as any)
    await auswertung(12)
    expect(ergebnis()).toContain('Unsicher')
    expect(c.textContent).toContain('Was bist du gelaufen?')
    await klick('Später')
    expect(c.textContent).not.toContain('Was bist du gelaufen?')
  })
  it('Radfahrt ohne Korrektur, mit Laufäquivalent', async () => {
    await auswertung(13)
    expect(c.textContent).toContain('Entspricht einem Lauf von')
    expect(knopf('Stimmt nicht? Korrigieren')).toBeUndefined()
  })
})

describe('Einheiten: Notiz', () => {
  it('Gefühl speichern und in der Liste sehen', async () => {
    await zeige('#/einheiten/11')
    await klick('Gut')
    await klick('Speichern')
    expect(c.textContent).toContain('Gespeichert am')
    expect(c.querySelector('.mc-einheitenliste')!.textContent).toContain('Notiz')
  })
})

describe('bisherige Ansicht und Auswertungen', () => {
  it('RunDetail zeigt die Korrektur', async () => {
    localStorage.setItem('run_labels', JSON.stringify({ 11: { art: 'schwelle', anzahl: 2, ts: '2030-06-14T08:00:00.000Z' } }))
    const akt = parseAllActivities(getCachedActivities()).find(a => a.id === 11)!
    const analyse = analyzeRun(akt.paceSec, akt.distanceKm, akt.avgHr, akt.maxHr, 45, 190, 60, 'Aufbau')
    await act(async () => root.render(<RunDetail analysis={analyse} act={akt} phase="Aufbau" plannedSession={null} deviation={null} vdot={45} onNoteSaved={() => {}} />))
    expect(c.textContent).toContain('Von dir korrigiert: Schwelle, 2 Belastungen')
  })
  it('withoutOtherKinds lässt nur Läufe ohne Korrektur oder mit passender Art', () => {
    const l = { 1: { art: 'locker', ts: '2030-06-14T08:00:00.000Z' }, 2: { art: 'strides', ts: '2030-06-14T08:00:00.000Z' }, 3: { art: null, ts: '2030-06-14T08:00:00.000Z' } } as any
    expect(Object.keys(withoutOtherKinds({ 1: [], 2: [], 3: [], 4: [] }, l, ['strides'])!)).toEqual(['2', '3', '4'])
  })
})
