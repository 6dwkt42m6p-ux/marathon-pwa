// T-333: Repro-Tests zum Review Wochen-Tausch/Sync (22.12.2026), R-Nummern siehe
// Trainingscoach/docs/superpowers/plans/2026-12-22-wochentausch-sync.md.
// R5–R7 kommen mit T-334, R8–R9 mit T-335 (bis dahin skip).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import TodayWorkout from './TodayWorkout'
import TrainingPlan from './TrainingPlan'
import { CoachSection } from './analysis/CoachSection'
import Analysis from './Analysis'
import { applyRemoteWeekOverrides, markWeekOverridePending, isWeekOverridePending, effectiveWeekOverrides } from '../lib/storage'
import { pushWeekOverride, flushPendingSync } from '../lib/syncActions'
import { parseAllActivities } from '../lib/strava'
import * as planLib from '../lib/plan'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const WK = '2026-12-14'
const S = { vdot: 47.9, maxHr: 190, restHr: 50, currentWeeklyKm: 50, runsPerWeek: 5, raceType1: 'hm', raceDate1: '2026-10-11', raceType2: 'marathon', raceDate2: '2027-04-25', preRaceEnabled: true, experience: 'fortgeschritten', name: '' } as any
const ses = (o: string, typ: string, km: number | null, tag = o, extra = {}) => ({ tag, original_tag: o, typ, km, vorgabe: '', struktur: '', dauer: '', hinweis: '', ...extra })
const ROLLE = { rolle: { art: 'kurz', dauer_min: [30, 45], hf: null, watt: null, ftp_test: false } }
// Live-Stand der Woche 14.12.2026
const LIVE = [ses('Mo', 'Regeneration', 7), ses('Di', 'Speed', 7), ses('Mi', 'Ausdauer', 10), ses('Do', 'Qualität ⭐', 8), ses('Fr', 'Aerob', null, 'Fr', ROLLE), ses('So', 'Ausdauer', 16)]
const OV = { [WK]: { Mi: 'Fr', Do: 'Sa', Fr: 'Mi' } }
const plan = (sessions: any[]) => ({ schemaVersion: 2, generatedAt: '2026-12-11T18:39:48Z', generatedBy: 'streamlit', vdot: 48, paces: { E_low: '6:00', E_high: '5:30', M: '4:40', T: '4:20', I: '4:00', R: '3:50' }, inputHash: 'x', weeks: [{ week_nr: 1, week_start: WK, phase: 'Aufbau', planned_km: 48, is_current: true, sessions }] })
const run = (day: string, km: number) => ({ id: Number(day.slice(8)), name: 'Lauf', type: 'Run', sport_type: 'Run', start_date: `${day}T09:00:00Z`, start_date_local: `${day}T10:00:00Z`, distance: km * 1000, moving_time: km * 330, elapsed_time: km * 330, total_elevation_gain: 0, average_speed: 3, average_heartrate: 140, max_heartrate: 160 })
let remote: any, sha: number, opts: any[], putDelay: number[], getGate: Promise<void> | null
const enc = (o: any) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
const dec = (s: string) => JSON.parse(decodeURIComponent(escape(atob(s))))
const R = (status: number, body: any) => ({ ok: status < 300, status, json: async () => body })
let c: HTMLDivElement, root: Root
let gs: typeof import('../lib/githubSync')
beforeEach(async () => {
  localStorage.clear(); localStorage.setItem('github_sync_token', 't')
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-20T18:00:00'))
  remote = {}; sha = 1; opts = []; putDelay = []; getGate = null
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o: any = {}) => {
    opts.push(o)
    if (o.method === 'PUT') {
      const b = JSON.parse(o.body); const d = putDelay.shift() ?? 0
      if (d) await new Promise(r => setTimeout(r, d))
      if (b.sha !== `s${sha}`) return R(409, {})
      remote = dec(b.content); sha++; return R(200, { content: { sha: `s${sha}` } })
    }
    const snap = R(200, { content: enc(remote), sha: `s${sha}` })
    if (getGate) { const g = getGate; getGate = null; await g }
    return snap
  }))
  gs = await import('../lib/githubSync')
  vi.setSystemTime(new Date(Date.now())); 
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers(); vi.unstubAllGlobals() })
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 30)) })
async function seed(d: any) { remote = d; sha++; await gs.fetchSync(true) }
const row = (typ: string) => Array.from(c.querySelectorAll('.session-row')).find(r => r.querySelector('.session-name')?.textContent === typ)?.querySelector('.session-day')?.textContent
async function today() { await act(async () => root.render(<TodayWorkout settings={S} />)); await settle() }
async function swap(day: string, target: string) {
  const r = Array.from(c.querySelectorAll('.session-row')).find(r => r.querySelector('.session-day')?.textContent === day)!
  await act(async () => (r.querySelector('.swap-btn') as HTMLElement).click())
  const b = Array.from(c.querySelectorAll('.day-pick-btn')).find(b => b.querySelector('.day-pick-label')?.textContent === target) as HTMLElement
  await act(async () => b.click()); await settle()
}
it('R1 Heute: Sa-Lauf nach Do→Sa (gepusht, nicht eingebacken) ist kein Ruhetag', async () => {
  localStorage.setItem('strava_activities', JSON.stringify([run('2026-12-19', 8)]))
  const { saveCachedActivities } = await import('../lib/strava') as any
  saveCachedActivities?.([run('2026-12-19', 8)])
  await seed({ plan: plan(LIVE), weekOverrides: OV }); await today()
  expect(row('Qualität ⭐')).toBe('Sa')
  expect(c.textContent).toContain('PLAN-CHECK')
  expect(c.textContent).not.toContain('Training statt Ruhetag')
})
for (const [d, km] of [['2026-12-18', 10], ['2026-12-19', 8]] as const)
it(`R2 Analyse: Lauf ${d} kein Ruhetag`, async () => {
  const acts = parseAllActivities([run(d, km)] as any)
  await act(async () => root.render(<CoachSection {...({ recentActs: acts, syncLoading: false, syncedPlan: (planLib as any).planWithOverrides?.(plan(LIVE), (w: string) => (OV as any)[w] ?? {}) ?? plan(LIVE), tsbData: null, expandedId: null, onToggleExpand() {}, effectiveVdot: 48, settings: S, syncedThreshold: null, syncedTestRuns: {}, noteVersion: 0, onNoteSaved() {} } as any)} />))
  expect(c.textContent).toContain('Lauf'); expect(c.textContent).not.toContain('Ruhetag trainiert')
})
it('R3 Rücktausch eines eingebackenen Tauschs wird angezeigt', async () => {
  await seed({ plan: plan([ses('Di', 'Speed', 7, 'Mi')]), weekOverrides: { [WK]: { Di: 'Mi' } } }); await today()
  expect(row('Speed')).toBe('Mi'); await swap('Mi', 'Di')
  expect(remote.weekOverrides[WK] ?? {}).toEqual({}); expect(row('Speed')).toBe('Di')
})
it('R4 zweiter Tausch nach Desktop-Tausch', async () => {
  await seed({ plan: plan([ses('Di', 'Speed', 7, 'Mi'), ses('Do', 'Qualität ⭐', 8)]), weekOverrides: { [WK]: { Di: 'Mi' } } }); await today()
  const errs: any[] = []; const h = (e: any) => { errs.push(String(e.error ?? e.message)); e.preventDefault() }; window.addEventListener('error', h)
  await swap('Do', 'Sa'); window.removeEventListener('error', h)
  expect(errs).toEqual([]); expect(row('Qualität ⭐')).toBe('Sa')
  expect(remote.weekOverrides[WK]).toEqual({ Di: 'Mi', Do: 'Sa' })
})
it('R4b Tausch AUF verschobenen/unverschobenen Tag', async () => {
  await seed({ plan: plan([ses('Di', 'Speed', 7, 'Mi'), ses('Do', 'Qualität ⭐', 8)]), weekOverrides: { [WK]: { Di: 'Mi' } } }); await today()
  await swap('Mi', 'Do')
  expect([row('Speed'), row('Qualität ⭐')]).toEqual(['Do', 'Mi'])
})
it.skip('R5 zwei schnelle Tausche: der letzte gewinnt remote', async () => {
  await seed({}); putDelay = [80, 5]
  const s1 = markWeekOverridePending(WK, 'a'); const p1 = pushWeekOverride(WK, { Di: 'Mi' }, s1)
  const s2 = markWeekOverridePending(WK, 'b'); const p2 = pushWeekOverride(WK, { Di: 'Do' }, s2)
  await Promise.all([p1, p2])
  expect(remote.weekOverrides[WK]).toEqual({ Di: 'Do' }); expect(isWeekOverridePending(WK)).toBe(false)
})
it.skip('R6 langsamer Lese-Request überschreibt den Push-Cache nicht', async () => {
  await seed({}); let open!: () => void; getGate = new Promise<void>(r => { open = r })
  vi.setSystemTime(new Date('2026-12-20T18:05:00'))
  const slow = gs.fetchSync()
  localStorage.setItem(`week_override_${WK}`, JSON.stringify([{ originalDay: 'Di', currentDay: 'Mi' }]))
  await pushWeekOverride(WK, { Di: 'Mi' }, markWeekOverridePending(WK)); open(); await slow
  const r = await gs.fetchSync(); applyRemoteWeekOverrides(r!.data.weekOverrides)
  expect(localStorage.getItem(`week_override_${WK}`)).not.toBeNull()
})
it.skip('R7 GET umgeht HTTP-Cache', async () => { await gs.fetchSync(true); expect(opts.at(-1).cache).toMatch(/no-store|no-cache|reload/) })
it.skip('R8 Rückkehr in die App lädt sync.json neu', async () => {
  await seed({ plan: plan(LIVE) }); await today(); const n = opts.length
  vi.setSystemTime(new Date('2026-12-20T20:00:00'))
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) }); await settle()
  expect(opts.length).toBeGreaterThan(n)
})
it.skip('R9 fehlgeschlagener Push ist sichtbar', async () => {
  await seed({ plan: plan(LIVE) }); await today(); const before = c.textContent
  const f = globalThis.fetch as any; f.mockImplementation(async () => R(403, {}))
  await swap('Do', 'Sa'); expect(isWeekOverridePending(WK)).toBe(true)
  expect(c.textContent).toMatch(/nicht gespeichert|ausstehend|nicht synchronisiert|fehlgeschlagen/i); void before
})
it('R10 Plan-Tab zeigt den Tausch', async () => {
  await seed({ plan: plan(LIVE), weekOverrides: OV })
  await act(async () => root.render(<TrainingPlan settings={S} />)); await settle()
  await act(async () => (c.querySelector('.plan-row') as HTMLElement).click())
  const q = Array.from(c.querySelectorAll('.plan-session')).find(e => e.textContent!.includes('Qualität'))!
  expect(q.textContent!.slice(0, 2)).toBe('Sa')
})

// ── Ergänzungen zu den Repro-Tests ──────────────────────────────────────────
const btn = (label: string) => Array.from(c.querySelectorAll('button')).find(b => b.textContent?.includes(label)) as HTMLElement
const local = (swaps: any) => localStorage.setItem(`week_override_${WK}`, JSON.stringify(swaps))
const failPuts = () => {
  const f = globalThis.fetch as any; const orig = f.getMockImplementation()
  f.mockImplementation(async (u: string, o: any = {}) => o.method === 'PUT' ? R(500, {}) : orig(u, o))
  return () => f.mockImplementation(orig)
}
it('Analyse-Tab: Badge und RunDetail nutzen den getauschten Tag (Verdrahtung useAnalysisData)', async () => {
  localStorage.setItem('strava_activities', JSON.stringify([run('2026-12-19', 8)]))
  await seed({ plan: plan(LIVE.map(s => ({ ...s, vorgabe: `V-${s.typ}` }))), weekOverrides: OV })
  await act(async () => root.render(<Analysis settings={S} effectiveVdot={48} onGoToSettings={() => {}} />)); await settle()
  expect(c.textContent).toContain('Coach-Auswertung'); expect(c.textContent).not.toContain('Ruhetag trainiert')
  const card = Array.from(c.querySelectorAll('*')).filter(e => e.textContent!.includes('19. Dez') && e.textContent!.includes('Lauf')).at(-1) as HTMLElement
  await act(async () => card.click()); await settle()
  expect(c.textContent).toContain('PLAN-CHECK · V-Qualität ⭐')
})
it('Plan-Check folgt einem Tausch sofort, ohne Neuladen', async () => {
  localStorage.setItem('strava_activities', JSON.stringify([run('2026-12-19', 8)]))
  await seed({ plan: plan(LIVE) }); await today()
  expect(c.textContent).toContain('Training statt Ruhetag')
  await swap('Do', 'Sa'); expect(c.textContent).not.toContain('Training statt Ruhetag')
})
it('Reset ohne Netz: Anzeige sofort original, flushPendingSync leert den Remote-Eintrag', async () => {
  await seed({ plan: plan([ses('Di', 'Speed', 7, 'Mi')]), weekOverrides: { [WK]: { Di: 'Mi' }, '2026-12-07': { Mo: 'Di' } } }); await today()
  const online = failPuts()
  await act(async () => btn('Zurücksetzen').click()); await settle()
  expect(row('Speed')).toBe('Di'); expect(isWeekOverridePending(WK)).toBe(true); expect(remote.weekOverrides[WK]).toEqual({ Di: 'Mi' })
  online(); const r = (await gs.fetchSync(true))!; applyRemoteWeekOverrides(r.data.weekOverrides)
  await flushPendingSync(r.data, r.sha)
  expect(remote.weekOverrides).toEqual({ [WK]: {}, '2026-12-07': { Mo: 'Di' } }); expect(isWeekOverridePending(WK)).toBe(false)
})
it('zweiter Tausch behält den ersten, auch wenn dessen Push erst per Flush ankam', async () => {
  local([{ originalDay: 'Di', currentDay: 'Mi' }]); markWeekOverridePending(WK)
  await seed({ plan: plan([ses('Di', 'Speed', 7), ses('Do', 'Qualität ⭐', 8)]) }); await today()
  const r = (await gs.fetchSync())!; await flushPendingSync(r.data, r.sha); expect(isWeekOverridePending(WK)).toBe(false)
  await swap('Do', 'Sa'); expect(remote.weekOverrides[WK]).toEqual({ Di: 'Mi', Do: 'Sa' })
})
it('Altbestand: pending Tausch inkl. Identitäts-Einträgen bleibt, reset_pending_* wird ignoriert', async () => {
  local([{ originalDay: 'Di', currentDay: 'Mi' }, { originalDay: 'Do', currentDay: 'Do' }]); markWeekOverridePending(WK)
  localStorage.setItem(`reset_pending_${WK}`, JSON.stringify({ since: '2026-12-11T18:39:48Z' }))
  await seed({ plan: plan([ses('Di', 'Speed', 7), ses('Do', 'Qualität ⭐', 8)]) }); await today()
  expect([row('Speed'), row('Qualität ⭐')]).toEqual(['Mi', 'Do']); expect(isWeekOverridePending(WK)).toBe(true)
})
it('Altbestand: nicht pending -> Remote gilt; korrupte Einträge werfen nicht', async () => {
  local([{ originalDay: 'Di', currentDay: 'So' }])
  await seed({ plan: plan([ses('Di', 'Speed', 7)]), weekOverrides: { [WK]: { Di: 'Mi' } } }); await today()
  expect(row('Speed')).toBe('Mi')
  local([null, 5, { originalDay: 'Di', currentDay: 'Fr' }]); markWeekOverridePending(WK)
  expect(effectiveWeekOverrides({ [WK]: { Di: 'Mi' }, x: null as any })).toEqual({ [WK]: { Di: 'Fr' } })
})
it('Doppeltag: Lauf + Rolle tauschen gemeinsam mit dem Zieltag und zurück', async () => {
  await seed({ plan: plan([ses('Di', 'Speed', 7), ses('Do', 'Regeneration', 6), ses('Do', 'Aerob', null, 'Do', ROLLE)]) }); await today()
  await swap('Do', 'Di')
  expect(remote.weekOverrides[WK]).toEqual({ Do: 'Di', Di: 'Do' })
  expect([row('Regeneration'), row('Aerob'), row('Speed')]).toEqual(['Di', '↳', 'Do'])
  await swap('Di', 'Do')
  expect(remote.weekOverrides[WK]).toEqual({}); expect([row('Speed'), row('Regeneration')]).toEqual(['Di', 'Do'])
})
for (const [name, status] of [['Serverfehler', 500], ['kein Zugriff', 403]] as const)
it(`sync.json nicht verfügbar (${name}): Heute, Plan und Analyse zeigen den Leerzustand`, async () => {
  vi.setSystemTime(new Date('2026-12-20T21:00:00')); (globalThis.fetch as any).mockImplementation(async () => R(status, {}))
  await today(); expect(c.textContent).not.toContain('Plan wird geladen'); expect(c.querySelector('.sessions-list')).toBeNull()
  await act(async () => root.render(<TrainingPlan settings={S} />)); await settle(); expect(c.textContent).toContain('Noch kein Trainingsplan')
  await act(async () => root.render(<Analysis settings={S} effectiveVdot={48} onGoToSettings={() => {}} />)); await settle(); expect(c.textContent!.length).toBeGreaterThan(0)
})
it('Payload ohne original_tag bleibt verbatim und ist nicht tauschbar', async () => {
  const old = [{ ...ses('So', 'Lang', 16), original_tag: undefined }, { ...ses('Mi', 'Speed', 7), original_tag: undefined }]
  const p = plan(old) as any
  expect(planLib.planWithOverrides(p, () => ({ Mi: 'Fr' })).weeks[0]).toBe(p.weeks[0])
  await seed({ plan: p, weekOverrides: { [WK]: { Mi: 'Fr' } } }); await today()
  expect(row('Speed')).toBe('Mi'); expect(c.querySelector('.swap-btn')).toBeNull(); expect(c.textContent).not.toContain('verschoben')
})
it('Plan-Check westlich von UTC (Befund 12)', async () => {
  const tz = process.env.TZ; process.env.TZ = 'America/New_York'
  try {
    vi.setSystemTime(new Date(2026, 11, 20, 18)); expect(new Date().getTimezoneOffset()).toBe(300)
    localStorage.setItem('strava_activities', JSON.stringify([run('2026-12-20', 16)]))
    await seed({ plan: plan(LIVE) }); await today(); expect(c.textContent).toContain('PLAN-CHECK')
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz }
})
it('applySwap: Zieltag belegt, Kette, Rücktausch, fremde Einträge bleiben', () => {
  const days = ['Di', 'Do', 'So']
  expect(planLib.applySwap({}, days, 'Di', 'Do')).toEqual({ Di: 'Do', Do: 'Di' })
  expect(planLib.applySwap({ Di: 'Do', Do: 'Di' }, days, 'Di', 'So')).toEqual({ Di: 'So', Do: 'Di', So: 'Do' })
  expect(planLib.applySwap({ Di: 'Mi', Fr: 'Sa' }, days, 'Di', 'Di')).toEqual({ Fr: 'Sa' })
})
for (const [name, back] of [['im Plan-Tab', false], ['zurück in Heute', true]] as const)
it(`T-333 Review: Rücktausch bei laufendem Push behält den Marker ${name}`, async () => {
  await seed({ plan: plan([ses('Di', 'Speed', 7), ses('Do', 'Qualität ⭐', 8)]) }); await today()
  let release!: () => void; const gate = new Promise<void>(r => { release = r }); let puts = 0
  const f = globalThis.fetch as any; const orig = f.getMockImplementation()
  f.mockImplementation(async (u: string, o: any = {}) => {
    if (o.method === 'PUT') { const n = ++puts; if (n === 1) await gate; if (n === 2) return R(500, {}) }
    return orig(u, o)
  })
  await swap('Di', 'Sa')
  vi.setSystemTime(new Date('2026-12-20T18:00:01'))  // sonst gleicher Stamp für beide Tausche
  await swap('Sa', 'Di')
  await act(async () => root.render(<TrainingPlan settings={S} />)); await settle()
  if (back) await today()
  expect(isWeekOverridePending(WK)).toBe(true)
  release(); await settle()
  expect(remote.weekOverrides[WK]).toEqual({ Di: 'Sa' }); expect(isWeekOverridePending(WK)).toBe(true)
  const r = (await gs.fetchSync(true))!; await flushPendingSync(r.data, r.sha)
  expect(remote.weekOverrides[WK]).toEqual({}); expect(isWeekOverridePending(WK)).toBe(false)
})
it('T-333 Review: Zurücksetzen erscheint auch, wenn der Tausch nur Tage ohne Einheit betrifft', async () => {
  await seed({ plan: plan([ses('Di', 'Speed', 7), ses('So', 'Ausdauer', 16)]), weekOverrides: { [WK]: { Mi: 'Fr', Fr: 'Mi' } } }); await today()
  expect(c.textContent).not.toContain('verschoben'); expect(btn('Zurücksetzen')).toBeTruthy()
  await act(async () => btn('Zurücksetzen').click()); await settle()
  expect(remote.weekOverrides[WK]).toEqual({}); expect(btn('Zurücksetzen')).toBeUndefined()
})
