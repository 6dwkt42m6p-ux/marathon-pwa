// T-338: Verpflegungszeile aus der Desktop-Payload, verbatim in Heute, Wochenplan und Einheitendetail.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Plan from './Plan'
import Heute from '../heute/Heute'
import { parseHash, type Route } from '../shell/route'
import type { BereichProps } from '../shell/types'
import { loadSettings } from '../../lib/storage'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const WK = '2026-12-14'
const S = { vdot: 47.9, maxHr: 190, restHr: 50, currentWeeklyKm: 50, runsPerWeek: 5, raceType1: 'hm', raceDate1: '2026-10-11', raceType2: 'marathon', raceDate2: '2027-04-18', preRaceEnabled: true, experience: 'fortgeschritten', name: '' } as any
const TEXT = '60 g/h: Gel (30 g) bei km 6, 11, 16 — mit Wasser.'
const FUEL = { rate_gh: 60, gel_g: 30, gels: [{ min: 30, km: 6 }], total_g: 90, text: TEXT }
const ses = (tag: string, typ: string, extra = {}) => ({ tag, original_tag: tag, typ, km: 10, vorgabe: '', struktur: '', dauer: '', hinweis: '', ...extra })
const plan = (sessions: any[]) => ({ schemaVersion: 2, generatedAt: '2026-12-11T18:39:48Z', generatedBy: 'streamlit', vdot: 48, paces: { E_low: '6:00', E_high: '5:30', M: '4:40', T: '4:20', I: '4:00', R: '3:50' }, inputHash: 'x', fuel: { gel_g: 30 }, weeks: [{ week_nr: 1, week_start: WK, phase: 'Aufbau', planned_km: 48, is_current: true, sessions }] })
const enc = (o: any) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
let remote: any, c: HTMLDivElement, root: Root

beforeEach(() => {
  localStorage.clear(); localStorage.setItem('github_sync_token', 't')
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-20T12:00:00'))
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ content: enc(remote), sha: 's1' }) })))
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers(); vi.unstubAllGlobals() })

function Rahmen({ Bereich, start }: { Bereich: typeof Plan; start: string }) {
  const [route, setRoute] = useState<Route>(() => parseHash(start))
  const props = {
    settings: S, activitiesVersion: 0, effectiveVdot: 48, syncedFtp: null, syncedThreshold: null,
    route, gehe: (r: Route) => setRoute(r), schliesse: () => setRoute(parseHash('#/plan/2026-W51')),
  } as unknown as BereichProps
  return <Bereich {...props} />
}
async function show(Bereich: typeof Plan, sessions: any[], weekOverrides = {}) {
  remote = { plan: plan(sessions), weekOverrides }
  const gs = await import('../../lib/githubSync'); await gs.fetchSync(true)
  const start = Bereich === Heute ? '#/heute' : '#/plan/2026-W51'
  await act(async () => root.render(<Rahmen key={start} Bereich={Bereich} start={start} />))
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
}
const karten = () => [...c.querySelectorAll('.mc-heutekarte')]
const eintrag = (tag: string) => c.querySelector(`[data-tag="${tag}"] button.mc-eintrag`) as HTMLElement
const detail = async (tag: string) => {
  await act(async () => eintrag(tag).click())
  return document.querySelector('.mc-einheit')!.textContent!
}

it('Heute: zeigt den Text wörtlich nur bei der Einheit mit Feld', async () => {
  await show(Heute, [ses('So', 'Speed'), ses('So', 'Ausdauer', { verpflegung: FUEL })])
  expect(karten()).toHaveLength(2)
  expect(karten()[0].querySelector('.mc-verpflegung')).toBeNull()
  expect(karten()[1].querySelector('.mc-verpflegung')!.textContent).toBe(`Verpflegung${TEXT}`)
})

for (const [name, verpflegung] of [['ohne Feld', undefined], ['null', null], ['mit leerem Text', { ...FUEL, text: '' }]] as const) {
  it(`Heute und Plan ${name}: keine Zeile`, async () => {
    const sessions = [ses('So', 'Ausdauer', { verpflegung })]
    await show(Heute, sessions)
    expect(karten()).toHaveLength(1)
    expect(c.textContent).not.toContain('Verpflegung')
    await show(Plan, sessions)
    await detail('So')
    expect(document.body.textContent).not.toContain('Verpflegung')
  })
}

it('Plan: zeigt den Text wörtlich nur im Detail der Einheit mit Feld', async () => {
  await show(Plan, [ses('Di', 'Speed'), ses('So', 'Ausdauer', { verpflegung: FUEL })])
  expect(await detail('So')).toContain(`Verpflegung${TEXT}`)
  expect(await detail('Di')).not.toContain('Verpflegung')
})

it('Wochen-Tausch: die Zeile wandert mit der Einheit', async () => {
  vi.setSystemTime(new Date('2026-12-15T12:00:00'))
  const sessions = [ses('Di', 'Speed'), ses('So', 'Ausdauer', { verpflegung: FUEL })]
  const swapped = { [WK]: { So: 'Di', Di: 'So' } }
  await show(Heute, sessions, swapped)
  expect(karten()[0].querySelector('.mc-verpflegung')!.textContent).toContain(TEXT)
  await show(Plan, sessions, swapped)
  expect(await detail('Di')).toContain(TEXT)
  expect(await detail('So')).not.toContain('Verpflegung')
})

it('Default des Marathon-Termins ist das offizielle Renndatum', () => {
  expect(loadSettings().raceDate2).toBe('2027-04-18')
})
