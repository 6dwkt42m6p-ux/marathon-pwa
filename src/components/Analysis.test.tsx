// T-299: Charakterisierungs-Test fuer Analysis.tsx — feste Fixture-Daten, Snapshot je Render-Abschnitt.
// Muss vor UND nach dem Umbau in Abschnitts-Komponenten + useAnalysisData identisch gruen sein.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { StravaActivity } from '../lib/strava'
import type { AppSettings } from '../lib/storage'
import type { SyncData, SyncedPlan, SyncedPlanSession } from '../lib/githubSync'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../lib/githubSync', async () => {
  const actual = await vi.importActual<typeof import('../lib/githubSync')>('../lib/githubSync')
  return { ...actual, hasToken: vi.fn(() => false), fetchSync: vi.fn(), pushSync: vi.fn() }
})
vi.mock('../lib/strava', async () => {
  const actual = await vi.importActual<typeof import('../lib/strava')>('../lib/strava')
  return {
    ...actual,
    getValidToken: vi.fn(async () => null),
    loadAnalyticsStreams: vi.fn(async () => ({
      strideDataById: STRIDES, workSplits: SPLITS, partial: true, fetched: 7, total: 19,
    })),
  }
})

import { fetchSync } from '../lib/githubSync'
import Analysis from './Analysis'

const NOW = new Date(2026, 9, 21, 12, 0, 0) // Mi 21.10.2026, lokal

const settings: AppSettings = {
  vdot: 47.9, maxHr: 190, restHr: 50, currentWeeklyKm: 50, runsPerWeek: 5,
  raceType1: 'hm', raceDate1: '2026-10-11', raceType2: 'marathon', raceDate2: '2027-04-25',
  preRaceEnabled: true, experience: 'fortgeschritten', name: '',
}

const pad = (n: number) => String(n).padStart(2, '0')
function local(d: Date, h = 7): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:00:00Z`
}
function addDays(d: Date, n: number): Date { const x = new Date(d); x.setDate(x.getDate() + n); return x }

let nextId = 1000
const STRIDES: Record<string, { strideCount: number; strides: { peakPaceSec: number }[] }> = {}
const SPLITS: Record<string, number[]> = {}

/** 20 Wochen deterministische Historie: Mo/Mi/Fr/So Laeufe (Di Qualitaet), Rad, Wanderung, Schwimmen. */
function buildActivities(): StravaActivity[] {
  nextId = 1000
  const acts: StravaActivity[] = []
  const monday = new Date(2026, 9, 19)
  for (let w = 0; w < 20; w++) {
    const wk = addDays(monday, -7 * w)
    const mk = (offset: number, p: Partial<StravaActivity> & { km: number; paceSec: number }): StravaActivity => {
      const d = addDays(wk, offset)
      const { km, paceSec, ...rest } = p
      const a: StravaActivity = {
        id: nextId++, name: `Lauf ${local(d).slice(0, 10)}`, type: 'Run', sport_type: 'Run',
        start_date: local(d), start_date_local: local(d),
        distance: km * 1000, moving_time: Math.round(km * paceSec), total_elevation_gain: 20 + w,
        average_heartrate: 148 + (w % 3), max_heartrate: 168, average_speed: 1000 / paceSec,
        ...rest,
      }
      return a
    }
    if (addDays(wk, 0) <= NOW) acts.push(mk(0, { km: 8, paceSec: 345 }))
    if (addDays(wk, 1) <= NOW) {
      const q = mk(1, { km: 10, paceSec: 290 - (w < 8 ? 0 : 6), workout_type: 3, average_heartrate: 168, name: `Tempo ${w}` })
      acts.push(q)
      if (w < 6) {
        SPLITS[String(q.id)] = [262 + w, 263 + w, 261 + w]
      }
    }
    if (addDays(wk, 2) <= NOW) {
      const e = mk(2, { km: 12, paceSec: 340 - (w < 8 ? 4 : 0), average_heartrate: 146 + (w < 8 ? 0 : 3) })
      acts.push(e)
      if (w < 5) STRIDES[String(e.id)] = { strideCount: 4 + w, strides: [{ peakPaceSec: 210 + w }, { peakPaceSec: 215 }] }
    }
    if (addDays(wk, 4) <= NOW) acts.push(mk(4, { km: 7, paceSec: 350 }))
    if (addDays(wk, 6) <= NOW) acts.push(mk(6, { km: 22 + (w % 3), paceSec: 335, average_heartrate: 150, total_elevation_gain: 80 }))
    if (w % 4 === 1) {
      const d = addDays(wk, 5)
      acts.push({
        id: nextId++, name: `Rad ${w}`, type: 'Ride', sport_type: 'Ride', start_date: local(d), start_date_local: local(d),
        distance: 45000, moving_time: 6300, total_elevation_gain: 300, average_heartrate: 135, max_heartrate: 160, average_speed: 7.1,
        weighted_average_watts: 190, average_watts: 175, device_watts: true,
      })
    }
    if (w % 5 === 2) {
      const d = addDays(wk, 5)
      acts.push({
        id: nextId++, name: `Wanderung ${w}`, type: 'Hike', sport_type: 'Hike', start_date: local(d), start_date_local: local(d),
        distance: 14000, moving_time: 14400, total_elevation_gain: 750, average_heartrate: 120, max_heartrate: 150, average_speed: 1,
      })
    }
    if (w === 0) {
      const d = addDays(wk, 1)
      acts.push({
        id: nextId++, name: 'Schwimmen', type: 'Swim', sport_type: 'Swim', start_date: local(d), start_date_local: local(d),
        distance: 1500, moving_time: 2400, total_elevation_gain: 0, average_speed: 0.6,
      })
    }
  }
  return acts
}

function session(tag: string, typ: string, km: number | null): SyncedPlanSession {
  return { tag, typ, km, vorgabe: 'locker', struktur: `${km} km`, dauer: '45 min', hinweis: '' }
}

function buildPlan(): SyncedPlan {
  const monday = new Date(2026, 9, 19)
  const weeks = []
  for (let w = 0; w < 12; w++) {
    const wk = addDays(monday, -7 * (11 - w) + 7 * 0)
    const start = `${wk.getFullYear()}-${pad(wk.getMonth() + 1)}-${pad(wk.getDate())}`
    weeks.push({
      week_nr: w + 1, week_start: start, phase: w < 6 ? 'Basis' : 'Aufbau', planned_km: w === 5 ? 0 : 40 + w * 2,
      is_current: w === 11,
      sessions: [session('Mo', 'Easy', 8), session('Di', 'Qualität ⭐', 10), session('Mi', 'Easy', 12), session('Fr', 'Easy', 7), session('So', 'Longrun', 22)],
    })
  }
  return {
    schemaVersion: 1, generatedAt: '2026-10-20T10:00:00Z', generatedBy: 'streamlit', vdot: 47.9,
    paces: { E_low: '6:00', E_high: '5:30', M: '4:40', T: '4:20', I: '4:00', R: '3:50' },
    inputHash: 'h', weeks,
  }
}

let container: HTMLDivElement
let root: Root

function seedDurability(acts: StravaActivity[]) {
  const longruns = acts.filter(a => a.distance >= 22000).slice(0, 8)
  longruns.forEach((a, i) => {
    localStorage.setItem(`_durability_${a.id}`, JSON.stringify({
      driftPct: 3 + (i % 3), paceFadePct: 1.5 + i * 0.2, gapAdjusted: false, durationS: 7500, distanceKm: 22,
      date: a.start_date_local.slice(0, 10),
    }))
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  localStorage.clear()
  for (const k of Object.keys(STRIDES)) delete STRIDES[k]
  for (const k of Object.keys(SPLITS)) delete SPLITS[k]
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function mount(extra: { plan?: SyncedPlan | null; threshold?: boolean } = {}) {
  const plan = extra.plan === undefined ? buildPlan() : extra.plan
  const data: SyncData = plan ? { plan, activityTemps: { '1000': 14 } } : {}
  ;(fetchSync as unknown as import('vitest').Mock).mockResolvedValue({ data, sha: 's' })
  await act(async () => {
    root.render(
      <Analysis
        settings={settings}
        onGoToSettings={() => {}}
        effectiveVdot={47.9}
        syncedFtp={250}
        syncedThreshold={extra.threshold ? { lthr: 172, threshold_pace_sec: 270, rest_hr: 50, is_fallback: false, source: 'x' } : null}
      />,
    )
  })
  await act(async () => { await Promise.resolve() })
  await act(async () => { await Promise.resolve() })
}

/** HTML in Abschnitte teilen (ein Snapshot je `section-title`), damit Diffs lokalisierbar bleiben. */
function sections(): Record<string, string> {
  const html = container.innerHTML
  const parts = html.split('<div class="section-title">')
  const out: Record<string, string> = { _head: parts[0] }
  parts.slice(1).forEach((p, i) => { out[`${String(i).padStart(2, '0')} ${p.slice(0, p.indexOf('</div>'))}`] = p })
  return out
}

describe('Analysis — Render-Abschnitte (T-299 Verhaltensgleichheit)', () => {
  it('ohne Strava-Daten: Connect-Hinweis', async () => {
    await mount()
    expect(container.innerHTML).toMatchSnapshot()
  })

  it('volle Daten + Plan: jeder Abschnitt', async () => {
    const acts = buildActivities()
    localStorage.setItem('strava_activities', JSON.stringify(acts))
    seedDurability(acts)
    await mount({ threshold: true })
    const s = sections()
    expect(Object.keys(s).length).toBeGreaterThan(8)
    for (const [k, v] of Object.entries(s)) expect(v).toMatchSnapshot(k)
  })

  it('ohne Plan, ohne LTHR: Kein-Plan-Hinweise', async () => {
    const acts = buildActivities()
    localStorage.setItem('strava_activities', JSON.stringify(acts))
    await mount({ plan: null })
    const s = sections()
    for (const [k, v] of Object.entries(s)) expect(v).toMatchSnapshot(k)
  })

  it('Interaktion: ⓘ-Toggles, Aktivitaet aufklappen (Lauf/Rad/Wanderung)', async () => {
    const acts = buildActivities()
    localStorage.setItem('strava_activities', JSON.stringify(acts))
    await mount()
    const click = async (el: Element | null | undefined) => { await act(async () => { (el as HTMLElement).click() }) }
    await click(container.querySelector('button[aria-label="Erklärung TSB"]'))
    await click(container.querySelector('button[aria-label="Erklärung ACWR"]'))
    expect(container.querySelectorAll('.kpi-help').length).toBeGreaterThanOrEqual(2)
    await click(container.querySelector('button[aria-label="Erklärung TSB"]'))
    const headers = Array.from(container.querySelectorAll('.activity-header'))
    expect(headers.length).toBeGreaterThan(3)
    await click(headers[0])
    const afterRun = container.querySelector('.activity-detail')?.innerHTML ?? ''
    expect(afterRun).not.toBe('')
    await click(headers[0])
    expect(container.querySelector('.activity-detail')).toBeNull()
    expect(container.innerHTML).toMatchSnapshot('nach Toggle/Collapse')
    // Rad + Wanderung aufklappen (jeweils eigener Detail-Zweig)
    for (const h of headers) {
      if (/Rad |Wanderung /.test(h.textContent ?? '')) await click(h)
    }
    expect(Array.from(container.querySelectorAll('.activity-detail')).map(e => e.innerHTML)).toMatchSnapshot('Rad/Wanderung expandiert')
    expect(afterRun).toMatchSnapshot('RunDetail expandiert')
  })
})
