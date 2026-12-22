// T-338: Verpflegungszeile aus der Desktop-Payload, verbatim in „Heute“ und „Plan“.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import TodayWorkout from './TodayWorkout'
import TrainingPlan from './TrainingPlan'
import { loadSettings } from '../lib/storage'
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
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-16T12:00:00'))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ content: enc(remote), sha: 's1' }) })))
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers(); vi.unstubAllGlobals() })

async function show(el: React.ReactElement, sessions: any[], weekOverrides = {}) {
  remote = { plan: plan(sessions), weekOverrides }
  const gs = await import('../lib/githubSync'); await gs.fetchSync(true)
  await act(async () => root.render(el))
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
}
const rowOf = (typ: string) => Array.from(c.querySelectorAll('.session-row')).find(r => r.querySelector('.session-name')?.textContent === typ)!
const open = (typ: string) => act(async () => (rowOf(typ).querySelector('.session-header') as HTMLElement).click())
const openWeek = () => act(async () => (c.querySelector('.plan-row') as HTMLElement).click())
const planRow = (typ: string) => Array.from(c.querySelectorAll('.plan-session')).find(r => r.textContent?.includes(typ))!

it('Heute: zeigt den Text wörtlich nur bei der Einheit mit Feld', async () => {
  await show(<TodayWorkout settings={S} />, [ses('Di', 'Speed'), ses('So', 'Ausdauer', { verpflegung: FUEL })])
  await open('Ausdauer')
  expect(rowOf('Ausdauer').textContent).toContain('🍬 Verpflegung')
  expect(rowOf('Ausdauer').textContent).toContain(TEXT)
  await open('Speed')
  expect(rowOf('Speed').querySelector('.session-detail')).not.toBeNull()
  expect(c.textContent).not.toContain('Verpflegung')
})

for (const [name, verpflegung] of [['ohne Feld', undefined], ['null', null], ['mit leerem Text', { ...FUEL, text: '' }]] as const) {
  it(`Heute und Plan ${name}: keine Zeile`, async () => {
    const sessions = [ses('So', 'Ausdauer', { verpflegung })]
    await show(<TodayWorkout settings={S} />, sessions)
    await open('Ausdauer')
    expect(rowOf('Ausdauer').querySelector('.session-detail')).not.toBeNull()
    expect(c.textContent).not.toContain('Verpflegung')
    await show(<TrainingPlan settings={S} />, sessions)
    await openWeek()
    expect(planRow('Ausdauer')).toBeDefined()
    expect(c.textContent).not.toContain('Verpflegung')
  })
}

it('Plan: zeigt den Text wörtlich bei der Einheit', async () => {
  await show(<TrainingPlan settings={S} />, [ses('Di', 'Speed'), ses('So', 'Ausdauer', { verpflegung: FUEL })])
  await openWeek()
  expect(planRow('Ausdauer').textContent).toContain(`🍬 Verpflegung: ${TEXT}`)
  expect(planRow('Speed').textContent).not.toContain('Verpflegung')
})

it('Wochen-Tausch: die Zeile wandert mit der Einheit', async () => {
  const sessions = [ses('Di', 'Speed'), ses('So', 'Ausdauer', { verpflegung: FUEL })]
  const swapped = { [WK]: { So: 'Di', Di: 'So' } }
  await show(<TodayWorkout settings={S} />, sessions, swapped)
  expect(rowOf('Ausdauer').querySelector('.session-day')?.textContent).toBe('Di')
  await open('Ausdauer')
  expect(rowOf('Ausdauer').textContent).toContain(TEXT)
  await show(<TrainingPlan settings={S} />, sessions, swapped)
  await openWeek()
  expect(planRow('Ausdauer').textContent).toContain('Di')
  expect(planRow('Ausdauer').textContent).toContain(TEXT)
  expect(planRow('Speed').textContent).not.toContain('Verpflegung')
})

it('Default des Marathon-Termins ist das offizielle Renndatum', () => {
  expect(loadSettings().raceDate2).toBe('2027-04-18')
})
