// T-328: Doppeltag in Heute und Wochenplan (Darstellung, Keys, Tausch zieht Zweiteinheit mit).
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Plan from './Plan'
import Heute from '../heute/Heute'
import { parseHash, type Route } from '../shell/route'
import type { BereichProps } from '../shell/types'
import fixture from '../../lib/__fixtures__/t328_double_day.json'
import { mondayOf, localISODate } from '../../lib/strava'
import type { AppSettings } from '../../lib/storage'
import type { SyncData, SyncedPlan, SyncedPlanWeek } from '../../lib/githubSync'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../lib/githubSync', async () => {
  const actual = await vi.importActual<typeof import('../../lib/githubSync')>('../../lib/githubSync')
  return { ...actual, hasToken: vi.fn(() => false), fetchSync: vi.fn(), pushSync: vi.fn() }
})
import { fetchSync } from '../../lib/githubSync'

// Donnerstag der Fixture-Woche: dort liegen Lauf und Rolle zusammen.
const JETZT = new Date('2027-01-07T12:00:00')
const weekStart = localISODate(mondayOf(JETZT))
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
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(JETZT)
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  localStorage.clear()
  container = document.createElement('div'); document.body.appendChild(container)
  root = createRoot(container)
  errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  ;(fetchSync as unknown as Mock).mockResolvedValue(sync())
})
afterEach(async () => {
  await act(async () => { root.unmount() }); container.remove(); vi.restoreAllMocks(); vi.useRealTimers()
})
function Rahmen({ Bereich, start }: { Bereich: typeof Plan; start: string }) {
  const [route, setRoute] = useState<Route>(() => parseHash(start))
  const props = {
    settings, activitiesVersion: 0, effectiveVdot: 48, syncedFtp: null, syncedThreshold: null,
    route, gehe: (r: Route) => setRoute(r), schliesse: () => setRoute(parseHash('#/plan/2027-W01')),
  } as unknown as BereichProps
  return <Bereich {...props} />
}
async function mount(Bereich: typeof Plan) {
  await act(async () => { root.render(<Rahmen Bereich={Bereich} start={Bereich === Heute ? '#/heute' : '#/plan/2027-W01'} />) })
  await act(async () => { await Promise.resolve() })
}
const keyWarnings = () => errSpy.mock.calls.filter((c: unknown[]) => String(c[0]).includes('same key') || String(c[0]).includes('unique "key"'))
const titel = (tag: string) => [...container.querySelectorAll(`[data-tag="${tag}"] .mc-eintrag-titel`)].map(t => t.textContent)
const karten = () => [...container.querySelectorAll('.mc-heutekarte h2')].map(t => t.textContent)
const klick = (e: Element) => act(async () => { (e as HTMLElement).click() })
const tausche = async (nr: number, ziel: string) => {
  await klick(container.querySelectorAll('[data-tag="Do"] button.mc-eintrag')[nr])
  await klick([...document.querySelectorAll('.mc-tagwahl button')].find(b => b.textContent === ziel)!)
}

describe('Heute — Doppeltag', () => {
  it('zeigt Lauf und Rolle am Do als zwei Karten, den Lauf zuerst, ohne Key-Warnung', async () => {
    await mount(Heute)
    expect(karten()).toEqual(['Regeneration', 'Rolle kurz'])
    expect(keyWarnings()).toHaveLength(0)
  })
})

describe('Wochenplan — Doppeltag', () => {
  it('beide Do-Einheiten und die Fr-Rolle, Vorgabe aus rolle, eindeutige Keys', async () => {
    await mount(Plan)
    expect(titel('Do')).toEqual(['Regeneration', 'Rolle kurz'])
    expect(titel('Fr')[0]).toContain('Rolle')
    await klick(container.querySelectorAll('[data-tag="Do"] button.mc-eintrag')[1])
    expect(document.querySelector('.mc-einheit')!.textContent).toContain('Puls 129–146 bpm')
    expect(keyWarnings()).toHaveLength(0)
  })

  it.each([['vom Lauf', 0], ['von der Rolle', 1]] as const)('Tausch Do → Sa %s aus verschiebt beide', async (_n, nr) => {
    await mount(Plan)
    await tausche(nr, 'Sa')
    expect(titel('Sa')).toEqual(['Regeneration', 'Rolle kurz'])
    expect(titel('Do')).toEqual([])
    expect(keyWarnings()).toHaveLength(0)
  })
})
