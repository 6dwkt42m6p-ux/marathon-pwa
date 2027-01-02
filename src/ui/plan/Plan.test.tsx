// T-347: jede vergangene Woche öffnet (auch ohne Plan), Verschieben speichert, Heute hat eigene Zustände.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Plan from './Plan'
import Heute from '../heute/Heute'
import { adoptSettings, pendingSettings } from '../../lib/appSettings'
import { parseHash, type Route } from '../shell/route'
import type { BereichProps } from '../shell/types'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const sync = vi.hoisted(() => ({ plan: null as any, data: null as any }))
vi.mock('../../hooks/useSyncData', async () => {
  const { useState } = await import('react')
  return {
    useSyncData: () => {
      const [, neu] = useState(0)
      return {
        data: sync.data, plan: sync.plan, loading: false,
        setWeekMap: (k: string, m: Record<string, string>) => {
          sync.data = { ...sync.data, weekOverrides: { ...sync.data?.weekOverrides, [k]: m } }; neu(n => n + 1)
        },
      }
    },
  }
})
const zurueck = vi.hoisted(() => vi.fn(async () => 'ueberholt' as const))
const speichern = vi.hoisted(() => vi.fn(async (_k: string, map: Record<string, string>) => ({ state: 'saved' as const, stored: true, map, error: null, access: false })))
vi.mock('../../lib/syncActions', async o => ({ ...(await o<object>()), saveWeekSwap: speichern, undoWeekSwap: zurueck }))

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
  localStorage.clear(); speichern.mockClear(); zurueck.mockClear()
  sync.plan = PLAN; sync.data = null
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers() })

describe('Rollentrainer je Woche (T-351)', () => {
  const rolle = { ...s('Fr', 0), typ: 'Rolle', rolle: { dauer_min: 45 } }
  const mitRolle = (roll_off: string[], off = false) => {
    sync.plan = { ...PLAN, weeks: PLAN.weeks.map(w => ({ ...w, roll_off: off && w.week === 4, sessions: off && w.week === 4 ? w.sessions : [...w.sessions, rolle] })) }
    adoptSettings({ profile: { values: { roll_off }, limits: {}, results: [] } })
  }

  it('schaltet eine kommende Woche ohne Rollentrainer und wieder zurück', async () => {
    mitRolle([])
    await zeige(Plan, '#/plan/2026-W53')
    await klick(knopf('Diese Woche ohne Rollentrainer'))
    expect(pendingSettings().map(m => m.changes)).toEqual([{ roll_off: { '2026-12-28': true } }])
    expect(c.textContent).toContain('Noch nicht gesendet')
    await klick(knopf('Rollentrainer wieder einplanen'))
    expect(pendingSettings().at(-1)!.changes).toEqual({ roll_off: { '2026-12-28': false } })
    await klick(knopf('Vorige Woche'))
    expect(c.textContent).not.toContain('Noch nicht gesendet')
  })

  it('kennt den Stand vom Mac und bietet vergangene Wochen nicht an', async () => {
    mitRolle(['2026-12-28'], true)
    await zeige(Plan, '#/plan/2026-W53')
    expect(c.textContent).toContain('Ohne Rollentrainer geplant')
    expect(knopf('Rollentrainer wieder einplanen')).toBeTruthy()
    await zeige(Plan, '#/plan/2026-W50')
    while (!knopf('Vorige Woche').disabled) await klick(knopf('Vorige Woche'))
    expect(knopf('Diese Woche ohne Rollentrainer')).toBeUndefined()
  })
})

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
    await klick(knopf('So, frei'))
    expect(speichern).toHaveBeenCalledWith('2026-12-21', { Sa: 'So' })
    expect(knopf('Rückgängig')).toBeTruthy()
  })
})

describe('Sperren', () => {
  const gesperrt = (name: RegExp) => [...document.querySelectorAll('button')].find(b => name.test(b.getAttribute('aria-label') ?? ''))!.disabled

  it('warnt in Plan und Heute vor langer Einheit am Vortag des Testlaufs', async () => {
    const mitTest = (vortag: number) => ({ ...PLAN, weeks: [woche('2026-12-21', 1), { ...woche('2026-12-28', 2), sessions: [s('Mi', vortag), { ...s('Do', 13), typ: 'Test 🎯' }] }] })
    const text = 'Testlauf Do 31.12.: Mi 30.12. ist mit 20 km zu lang (höchstens 8 km locker).'
    sync.plan = mitTest(20)
    await zeige(Plan, '#/plan/2026-W53')
    expect(c.textContent).toContain(text)
    vi.setSystemTime(new Date('2026-12-28T12:00:00'))
    await zeige(Heute as unknown as typeof Plan, '#/heute')
    expect(c.textContent).toContain(text)
    sync.plan = mitTest(8)
    await zeige(Plan, '#/plan/2026-W53')
    expect(c.textContent).not.toContain('zu lang')
  })

  it('nennt eine Woche ohne Rollentrainer (T-356)', async () => {
    const text = 'Ohne Rollentrainer geplant'
    sync.plan = { ...PLAN, weeks: [woche('2026-12-21', 1), { ...woche('2026-12-28', 2), roll_off: true }] }
    await zeige(Plan, '#/plan/2026-W53')
    expect(c.textContent).toContain(text)
    sync.plan = PLAN
    await zeige(Plan, '#/plan/2026-W53')
    expect(c.textContent).not.toContain(text)
  })

  it('vergangene Woche mit Tausch ist nur zum Lesen', async () => {
    sync.data = { weekOverrides: { '2026-12-14': { Di: 'Do' } } }
    await zeige(Plan, '#/plan/2026-W51.Sa-0')
    expect(knopf('Alle Verschiebungen zurücksetzen')).toBeUndefined()
    expect(document.querySelector('.mc-verschieben')).toBeNull()
  })

  it('vergangene Tage sind als Ziel deaktiviert und begründet', async () => {
    await zeige(Plan, '#/plan/2026-W52.Sa-0')
    expect(gesperrt(/^Mo, gesperrt/)).toBe(true)
    expect(document.querySelector('.mc-verschieben')!.textContent).toContain('vorbei')
  })

  it('zwei Einheiten an einem Tag: beide sichtbar und zu öffnen, kein Tausch', async () => {
    const w = woche('2026-12-28', 4)
    sync.plan = { ...PLAN, weeks: [woche('2026-12-21', 3), { ...w, sessions: [...w.sessions, { ...s('Sa', 3), typ: 'Regeneration', original_tag: 'Di' }] }] }
    for (const n of [0, 1]) {
      await zeige(Plan, `#/plan/2026-W53.Sa-${n}`)
      expect(document.querySelectorAll('[data-tag="Sa"] button.mc-eintrag')).toHaveLength(2)
      expect(c.textContent).toContain('Zwei Einheiten an diesem Tag')
      expect(document.querySelector('.mc-tagwahl')).toBeNull()
    }
  })

  it('verwirft Rückgängig mit Erklärung, wenn die Woche inzwischen anders ist', async () => {
    await zeige(Plan, '#/plan/2026-W52.Sa-0')
    await klick(knopf('So, frei'))
    await klick(knopf('Rückgängig'))
    expect(zurueck).toHaveBeenCalledWith('2026-12-21', { Sa: 'So' }, {})
    expect(speichern).toHaveBeenCalledTimes(1)
    expect(c.textContent).toContain('inzwischen geändert')
    expect(knopf('Rückgängig')).toBeUndefined()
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

describe('Reisewoche mit optionalen Läufen (T-354)', () => {
  const opt = (tag: string) => ({ ...s(tag, 5), optional: true })
  const lauf = { id: 1, name: 'Testlauf', type: 'Run', sport_type: 'Run', start_date: '2026-12-21T08:00:00Z', start_date_local: '2026-12-21T08:00:00Z',
    distance: 10000, moving_time: 3000, elapsed_time: 3000, total_elevation_gain: 0, average_speed: 3.33 }
  const reise = (sessions: object[]) => {
    localStorage.setItem('strava_activities', JSON.stringify([lauf]))
    sync.plan = { ...PLAN, weeks: [{ week_nr: 3, week_start: '2026-12-21', phase: 'Urlaub 🏝️', planned_km: 25, sessions }] }
  }

  it('Plan: benannt, gekennzeichnet, Soll ohne optionale km', async () => {
    reise([s('Mo', 10), opt('Di'), opt('Mi'), opt('So')])
    await zeige(Plan, '#/plan/2026-W52.Di-0')
    expect(c.textContent).toContain('Reise, Laufen optional')
    expect(c.textContent).toContain('von 10 km, dazu bis 15 km optional')
    expect(document.querySelector('[data-tag="Di"] .mc-marker')!.textContent).toBe('optional')
    expect(document.body.textContent).toContain('Optional, nicht gelaufen')
    expect(document.body.textContent).not.toMatch(/ausgefallen/i)
    await act(async () => root.render(<Rahmen key="u" Bereich={Plan} start="#/plan/uebersicht" />))
    expect([...c.querySelectorAll('.mc-phase h2')].map(h => h.textContent)).toEqual(['Reise, Laufen optional'])
  })

  it('Plan ohne optionale Einheit: kein Zusatz', async () => {
    reise([s('Mo', 10)])
    await zeige(Plan, '#/plan/2026-W52')
    expect(c.textContent).toContain('von 25 km')
    expect(c.textContent).not.toMatch(/dazu bis|km optional/)
    expect(c.querySelector('.mc-marker')).toBeNull()
  })

  it('Heute: nichts fehlt, freier Tag heißt Reise', async () => {
    reise([s('Mo', 10), opt('Di'), opt('So')])
    await zeige(Heute, '#/heute')
    expect(c.textContent).not.toMatch(/ausgefallen|fehlt|Urlaub/i)
    expect(c.textContent).toContain('Laufen ist auf dieser Reise optional')
    expect(c.textContent).toMatch(/Als Nächstes Sonntag: .*optional/)
  })

  it('Heute: optionale Einheit trägt das Kennzeichen, Soll 0 bleibt ohne Quote', async () => {
    reise([opt('Sa')])
    await zeige(Heute, '#/heute')
    expect(c.querySelector('.mc-heutekarte .mc-marker')!.textContent).toBe('optional')
    expect(c.textContent).not.toContain('von 0 km')
  })
})
