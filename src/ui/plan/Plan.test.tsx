// T-347: jede vergangene Woche öffnet (auch ohne Plan), Verschieben speichert, Heute hat eigene Zustände.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Plan from './Plan'
import Heute from '../heute/Heute'
import { parseHash, type Route } from '../shell/route'
import type { BereichProps } from '../shell/types'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const sync = vi.hoisted(() => ({ plan: null as any, data: null as any }))
vi.mock('../../hooks/useSyncData', () => ({ useSyncData: () => ({ data: sync.data, plan: sync.plan, loading: false, setWeekMap: () => {} }) }))
const speichern = vi.hoisted(() => vi.fn(async (_k: string, map: Record<string, string>) => ({ state: 'saved' as const, stored: true, map, error: null, access: false })))
vi.mock('../../lib/syncActions', async o => ({ ...(await o<object>()), saveWeekSwap: speichern }))

const s = (tag: string, km: number) => ({ tag, original_tag: tag, typ: 'Easy', km, vorgabe: '@ 5:00 /km', dauer: '50 min', hinweis: '' })
const woche = (week_start: string, n: number) => ({ week: n, week_start, phase: 'Aufbau', planned_km: 20, sessions: [s('Di', 8), s('Sa', 12)] })
const PLAN = { generatedAt: '2026-12-26T06:00:00Z', vdot: 45, weeks: [woche('2026-12-07', 1), woche('2026-12-14', 2), woche('2026-12-21', 3), woche('2026-12-28', 4)] }

let c: HTMLDivElement, root: Root
function Rahmen({ Bereich, start }: { Bereich: typeof Plan; start: string }) {
  const [route, setRoute] = useState<Route>(() => parseHash(start))
  const props = {
    settings: { raceDate1: '2027-04-18', raceDate2: '' }, activitiesVersion: 0, syncedFtp: null, syncedThreshold: null,
    route, gehe: (r: Route) => setRoute(r), schliesse: () => setRoute(parseHash('#/plan')),
  } as unknown as BereichProps
  return <Bereich {...props} />
}
const zeige = (Bereich: typeof Plan, start: string) => act(async () => root.render(<Rahmen Bereich={Bereich} start={start} />))
const knopf = (name: string) => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === name || b.getAttribute('aria-label') === name)!
const klick = (b: Element) => act(async () => { (b as HTMLElement).click() })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-26T12:00:00'))
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any
  localStorage.clear(); speichern.mockClear()
  sync.plan = PLAN; sync.data = null
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers() })

describe('Plan', () => {
  it('öffnet jede vergangene Woche mit sieben Tagen', async () => {
    await zeige(Plan, '#/plan')
    let n = 0
    while (!knopf('Vorige Woche').disabled) {
      await klick(knopf('Vorige Woche')); n++
      expect(c.querySelectorAll('.mc-tag, .mc-spalte')).toHaveLength(7)
    }
    expect(n).toBe(2)
  })

  it('benennt eine Woche ohne gespeicherten Plan', async () => {
    localStorage.setItem('mc_activities', JSON.stringify([]))
    sync.plan = { ...PLAN, weeks: [woche('2026-12-07', 1), woche('2026-12-21', 3)] }
    await zeige(Plan, '#/plan/2026-W51')
    expect(c.textContent).toContain('kein Plan gespeichert')
  })

  it('tauscht zwei Tage über den gemeinsamen Speicherweg', async () => {
    await zeige(Plan, '#/plan/2026-W52.Sa-0')
    await klick(knopf('Mo, frei'))
    expect(speichern).toHaveBeenCalledWith('2026-12-21', { Sa: 'Mo' })
    expect(knopf('Rückgängig')).toBeTruthy()
  })
})

describe('Heute', () => {
  it('zeigt Ruhetag, Einheit und fehlenden Plan', async () => {
    await zeige(Heute, '#/heute')
    expect(knopf('Ansehen')).toBeTruthy()
    vi.setSystemTime(new Date('2026-12-24T12:00:00'))
    await act(async () => root.render(<Rahmen key="r" Bereich={Heute} start="#/heute" />))
    expect(c.textContent).toContain('Ruhetag')
    sync.plan = null
    await act(async () => root.render(<Rahmen key="p" Bereich={Heute} start="#/heute" />))
    expect(c.textContent).toContain('Noch kein Trainingsplan')
  })
})
