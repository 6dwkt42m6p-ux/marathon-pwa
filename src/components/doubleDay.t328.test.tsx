// T-328: Doppeltag in TodayWorkout + TrainingPlan (Darstellung, Keys, Tausch zieht Zweiteinheit mit).
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import TodayWorkout from './TodayWorkout'
import TrainingPlan from './TrainingPlan'
import fixture from '../lib/__fixtures__/t328_double_day.json'
import { mondayOf, localISODate } from '../lib/strava'
import type { AppSettings } from '../lib/storage'
import type { SyncData, SyncedPlan, SyncedPlanWeek } from '../lib/githubSync'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../lib/githubSync', async () => {
  const actual = await vi.importActual<typeof import('../lib/githubSync')>('../lib/githubSync')
  return { ...actual, hasToken: vi.fn(() => false), fetchSync: vi.fn(), pushSync: vi.fn() }
})
import { fetchSync } from '../lib/githubSync'

const weekStart = localISODate(mondayOf(new Date()))
const settings: AppSettings = {
  vdot: 47.9, maxHr: 190, restHr: 50, currentWeeklyKm: 50, runsPerWeek: 5,
  raceType1: 'hm', raceDate1: '2026-10-11', raceType2: 'marathon', raceDate2: '2027-04-25',
  preRaceEnabled: true, experience: 'fortgeschritten', name: '',
}
const srcWeek = (fixture.weeks as unknown as SyncedPlanWeek[]).find(w => w.week_start === '2027-01-04')!

function plan(): SyncedPlan {
  return {
    schemaVersion: 1, generatedAt: new Date().toISOString(), generatedBy: 'streamlit', vdot: 47.9,
    paces: { E_low: '6:00', E_high: '5:30', M: '4:40', T: '4:20', I: '4:00', R: '3:50' },
    inputHash: 'h', weeks: [{ ...srcWeek, week_start: weekStart, is_current: true }],
  }
}
function sync(): { data: SyncData; sha: string } { return { data: { plan: plan() }, sha: 's' } }

let container: HTMLDivElement
let root: Root
let errSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  localStorage.clear()
  container = document.createElement('div'); document.body.appendChild(container)
  root = createRoot(container)
  errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  ;(fetchSync as unknown as Mock).mockResolvedValue(sync())
})
afterEach(async () => {
  await act(async () => { root.unmount() }); container.remove(); vi.restoreAllMocks()
})
async function mount(el: React.ReactElement) {
  await act(async () => { root.render(el) })
  await act(async () => { await Promise.resolve() })
}
const keyWarnings = () => errSpy.mock.calls.filter((c: unknown[]) => String(c[0]).includes('same key') || String(c[0]).includes('unique "key"'))
const rows = () => Array.from(container.querySelectorAll('.session-row'))
const dayOfRow = (i: number) => rows()[i].querySelector('.session-day')?.textContent

describe('TodayWorkout — Doppeltag', () => {
  it('zeigt Lauf und Rolle am Do als zwei Karten mit Rollen-Badge und Vorgabe aus rolle, ohne Key-Warnung', async () => {
    await mount(<TodayWorkout settings={settings} />)
    const doRows = rows().filter(r => r.textContent?.includes('Regeneration') || r.textContent?.includes('Rolle'))
    expect(doRows.length).toBe(3)  // Do-Lauf, Do-Rolle, Fr-Rolle
    expect(container.querySelectorAll('.rolle-badge').length).toBe(2)
    expect(container.textContent).toContain('HF 129–146 bpm')
    expect(keyWarnings()).toHaveLength(0)
  })

  it('Lauf steht vor der Rolle; Zweiteinheit hat keinen eigenen Verschieben-Knopf', async () => {
    await mount(<TodayWorkout settings={settings} />)
    const i = rows().findIndex(r => r.textContent?.includes('Regeneration'))
    expect(rows()[i + 1].textContent).toContain('Rolle')
    expect(rows()[i + 1].querySelector('.swap-btn')).toBeNull()
    expect(rows()[i].querySelector('.swap-btn')).not.toBeNull()
  })

  it('Tausch Do → Sa verschiebt die Zweiteinheit mit', async () => {
    await mount(<TodayWorkout settings={settings} />)
    const i = rows().findIndex(r => r.textContent?.includes('Regeneration'))
    await act(async () => { (rows()[i].querySelector('.swap-btn') as HTMLButtonElement).click() })
    const sa = Array.from(container.querySelectorAll('.day-pick-btn')).find(b => b.textContent?.includes('Sa')) as HTMLButtonElement
    await act(async () => { sa.click() })
    const saIdx = rows().findIndex(r => dayOfRow(rows().indexOf(r)) === 'Sa')
    expect(rows()[saIdx].textContent).toContain('Regeneration')
    expect(rows()[saIdx + 1].textContent).toContain('Rolle kurz')
    const doIdx = rows().findIndex(r => dayOfRow(rows().indexOf(r)) === 'Do')
    expect(rows()[doIdx].className).toContain('rest-day')
    expect(keyWarnings()).toHaveLength(0)
  })
})

describe('TrainingPlan — Doppeltag', () => {
  it('expandierte Woche: beide Do-Einheiten, eindeutige Keys, Rollen-Badge', async () => {
    await mount(<TrainingPlan settings={settings} />)
    await act(async () => { (container.querySelector('.plan-row') as HTMLElement).click() })
    const doCards = Array.from(container.querySelectorAll('.plan-session')).filter(c => c.textContent?.startsWith('Do'))
    expect(doCards).toHaveLength(2)
    expect(container.querySelectorAll('.rolle-badge').length).toBe(2)
    expect(keyWarnings()).toHaveLength(0)
  })
})
