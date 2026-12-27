// T-217 regression: a day-swap saved on the iPhone (localStorage `week_override_<wKey>` +
// pending `weekOverrides` push) must survive a reload. Before the fix, `assignments` was only
// initialized once at mount (`wKey` still 'noweek', fetchSync resolves later) — a real override
// was silently invisible after every app start/tab switch (no ↻ marker, no Reset button).
//
// Fall A/B/C below mirror the ticket's probe exactly. React 19 no longer ships `act` from
// 'react-dom/test-utils' as the primary entry point — imported from 'react' directly, per the
// framework's own guidance. This is the first .tsx component-mount test in this repo (all other
// component tests exercise pure exported helpers) — vitest `test.include` had to be widened to
// `src/**/*.test.{ts,tsx}` (vite.config.ts) for this file to even be picked up.
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import TodayWorkout from './TodayWorkout'
import { buildSettingsPushPayload } from '../lib/syncActions'
import { mondayOf, localISODate } from '../lib/strava'
import type { AppSettings } from '../lib/storage'
import { markWeekOverridePending, isWeekOverridePending, pendingWeekOverrideMaps } from '../lib/storage'
import type { SyncData, SyncedPlan, SyncedPlanSession } from '../lib/githubSync'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../lib/githubSync', async () => {
  const actual = await vi.importActual<typeof import('../lib/githubSync')>('../lib/githubSync')
  return {
    ...actual,
    hasToken: vi.fn(() => false),
    fetchSync: vi.fn(),
    pushSync: vi.fn(),
  }
})

import { fetchSync, hasToken, pushSync } from '../lib/githubSync'

const weekStart = localISODate(mondayOf(new Date()))

const baseSettings: AppSettings = {
  vdot: 47.9,
  maxHr: 190,
  restHr: 50,
  currentWeeklyKm: 50,
  runsPerWeek: 5,
  raceType1: 'hm',
  raceDate1: '2026-10-11',
  raceType2: 'marathon',
  raceDate2: '2027-04-25',
  preRaceEnabled: true,
  experience: 'fortgeschritten',
  name: '',
}

function buildPlan(sessions: SyncedPlanSession[]): SyncedPlan {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generatedBy: 'streamlit',
    vdot: baseSettings.vdot,
    paces: { E_low: '6:00', E_high: '5:30', M: '4:40', T: '4:20', I: '4:00', R: '3:50' },
    inputHash: 'test-hash',
    weeks: [{
      week_nr: 1,
      week_start: weekStart,
      phase: 'Basis',
      planned_km: 40,
      is_current: true,
      sessions,
    }],
  }
}

function syncResult(plan: SyncedPlan, weekOverrides?: Record<string, Record<string, string>>): { data: SyncData; sha: string } {
  return { data: { plan, weekOverrides }, sha: 'sha-1' }
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  vi.restoreAllMocks()
})

async function mount() {
  await act(async () => {
    root.render(<TodayWorkout settings={baseSettings} />)
  })
  // Second flush: state updates from the resolved fetchSync() promise trigger the wKey/syncedPlan
  // effect (T-217 AC3), which itself schedules another render — give it a tick to settle.
  await act(async () => { await Promise.resolve() })
}

describe('TodayWorkout — T-217 day-swap persists across reload', () => {
  it('Fall A: override already applied by Desktop (tag shifted, original_tag set, weekOverrides has it) → marker + reset shown, session at Mi, not shifted a second time', async () => {
    localStorage.setItem(`week_override_${weekStart}`, JSON.stringify([{ originalDay: 'Di', currentDay: 'Mi' }]))
    const plan = buildPlan([
      { tag: 'Mi', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, { [weekStart]: { Di: 'Mi' } }))

    await mount()

    const text = container.textContent ?? ''
    expect(text).toContain('↻ verschoben')
    expect(text).toContain('Zurücksetzen')

    const miRow = Array.from(container.querySelectorAll('.session-row')).find(row => row.textContent?.includes('Easy'))
    expect(miRow).toBeTruthy()
    const dayLabel = miRow!.querySelector('.session-day')?.textContent
    expect(dayLabel).toBe('Mi')
  })

  it('Fall B: pending local-only override (weekOverrides empty, Desktop has not rebuilt yet) → session shown at Mi, marker shown', async () => {
    localStorage.setItem(`week_override_${weekStart}`, JSON.stringify([{ originalDay: 'Di', currentDay: 'Mi' }]))
    // T-260 P-06: "lokal-only" heißt seit T-260 explizit pending (Push noch nicht bestätigt).
    markWeekOverridePending(weekStart)
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, {}))

    await mount()

    const text = container.textContent ?? ''
    expect(text).toContain('↻ verschoben')

    const miRow = Array.from(container.querySelectorAll('.session-row')).find(row => row.textContent?.includes('Easy'))
    expect(miRow).toBeTruthy()
    expect(miRow!.querySelector('.session-day')?.textContent).toBe('Mi')

    // Di must now show as a rest day — the session moved away from it.
    const diRow = Array.from(container.querySelectorAll('.session-row')).find(
      row => row.querySelector('.session-day')?.textContent === 'Di'
    )
    expect(diRow?.className).toContain('rest-day')
  })

  it('Fall C: old sync.json without original_tag, no overrides at all → no marker, no reset button', async () => {
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, undefined))

    await mount()

    const text = container.textContent ?? ''
    expect(text).not.toContain('↻ verschoben')
    expect(text).not.toContain('Zurücksetzen')
  })

  it('Fall D: echter Zwei-Wege-Tausch (Do↔So) — Desktop hat beide Richtungen gebaut, weekOverrides + lokaler Override enthalten beide → A an So, B an Do, beide mit Marker, kein weiterer Shift', async () => {
    // T-217 review fix-loop 1: bei einem Einzel-Tausch (Fall A) waere ein Doppel-Shift zufaellig
    // idempotent (Ziel-Tag bleibt gleich) — der Zwei-Wege-Fall aus dem Ticket-Befund ist die
    // einzige Konstellation, in der ein Bug (volatile `tag`-Identitaet statt `original_tag`)
    // sichtbar zu einem FALSCHEN Endzustand fuehren wuerde (A landet bei B's altem Slot statt am
    // Ziel), nicht nur zu einem no-op.
    localStorage.setItem(`week_override_${weekStart}`, JSON.stringify([
      { originalDay: 'Do', currentDay: 'So' },
      { originalDay: 'So', currentDay: 'Do' },
    ]))
    const plan = buildPlan([
      { tag: 'So', typ: 'Lauf A', km: 18, vorgabe: 'lang', struktur: '18km locker', dauer: '100 min', hinweis: 'Salz mitnehmen', original_tag: 'Do' },
      { tag: 'Do', typ: 'Lauf B', km: 10, vorgabe: 'mittel', struktur: '10km locker', dauer: '55 min', hinweis: 'entspannt', original_tag: 'So' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, { [weekStart]: { Do: 'So', So: 'Do' } }))

    await mount()

    const text = container.textContent ?? ''
    // Both sessions carry the marker — two occurrences of the shifted-day text.
    expect(text.split('↻ verschoben').length - 1).toBe(2)
    expect(text).toContain('Zurücksetzen')

    const rows = Array.from(container.querySelectorAll('.session-row'))
    const soRow = rows.find(row => row.querySelector('.session-day')?.textContent === 'So')
    const doRow = rows.find(row => row.querySelector('.session-day')?.textContent === 'Do')

    expect(soRow?.textContent).toContain('Lauf A')
    expect(soRow?.textContent).not.toContain('Lauf B')
    expect(doRow?.textContent).toContain('Lauf B')
    expect(doRow?.textContent).not.toContain('Lauf A')

    // Exactly one row each — no duplication, no third phantom slot from a re-applied shift.
    expect(rows.filter(r => r.textContent?.includes('Lauf A')).length).toBe(1)
    expect(rows.filter(r => r.textContent?.includes('Lauf B')).length).toBe(1)
  })

  it('Fall E: Zurücksetzen auf Desktop-gebautem Tausch → Anzeige sofort auf Original-Tag, Push-Payload leer', async () => {
    ;(hasToken as unknown as Mock).mockReturnValue(true)
    ;(pushSync as unknown as Mock).mockResolvedValue(undefined)
    const plan = buildPlan([
      { tag: 'Mi', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, { [weekStart]: { Di: 'Mi' } }))

    await mount()

    // Sanity: before the click the swap is shown as Desktop built it (Mi).
    let miRow = Array.from(container.querySelectorAll('.session-row')).find(row => row.textContent?.includes('Easy'))
    expect(miRow!.querySelector('.session-day')?.textContent).toBe('Mi')

    const resetBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Zurücksetzen'))!
    await act(async () => {
      resetBtn.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    const text = container.textContent ?? ''
    // T-333: gilt sofort überall; der Push ist durch, also wartet nichts mehr.
    expect(isWeekOverridePending(weekStart)).toBe(false)
    expect(text).not.toContain('↻ verschoben')
    expect(text).not.toContain('Zurücksetzen')

    const diRow = Array.from(container.querySelectorAll('.session-row')).find(
      row => row.querySelector('.session-day')?.textContent === 'Di'
    )
    expect(diRow?.textContent).toContain('Easy')
    miRow = Array.from(container.querySelectorAll('.session-row')).find(row => row.textContent?.includes('Easy'))
    expect(miRow!.querySelector('.session-day')?.textContent).toBe('Di')

    expect(pushSync).toHaveBeenCalled()
    const lastCall = (pushSync as unknown as Mock).mock.calls.at(-1)!
    const pushedData = lastCall[0] as SyncData
    expect(pushedData.weekOverrides?.[weekStart]).toEqual({})
  })

  it('Fall F: noch nicht übertragener Reset gilt trotz altem Remote-Tausch und bleibt pending', async () => {
    localStorage.setItem(`week_override_${weekStart}`, '[]')
    markWeekOverridePending(weekStart)
    const plan = buildPlan([
      { tag: 'Mi', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, { [weekStart]: { Di: 'Mi' } }))

    await mount()

    const row = Array.from(container.querySelectorAll('.session-row')).find(r => r.textContent?.includes('Easy'))
    expect(row!.querySelector('.session-day')?.textContent).toBe('Di')
    expect(container.textContent).not.toContain('Zurücksetzen')
    expect(isWeekOverridePending(weekStart)).toBe(true)
  })

  it('Fall G (Fix-Loop 1): Reset (alt) + unabhängiger NEUER Desktop-Tausch (generatedAt neu) → Hinweis weg, neuer Tausch sichtbar statt weggemaskiert', async () => {
    ;(hasToken as unknown as Mock).mockReturnValue(true)
    ;(pushSync as unknown as Mock).mockResolvedValue(undefined)

    const oldGeneratedAt = new Date(Date.now() - 60_000).toISOString()
    const planV1: SyncedPlan = {
      ...buildPlan([
        { tag: 'Mi', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
      ]),
      generatedAt: oldGeneratedAt,
    }
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(planV1, { [weekStart]: { Di: 'Mi' } }))

    await mount()
    const resetBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Zurücksetzen'))!
    await act(async () => {
      resetBtn.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    // T-333: ohne Pending-Hinweis; der Reset ist sofort sichtbar.
    expect(container.textContent).not.toContain('↻ verschoben')

    // Simuliert einen App-Neustart/Tab-Wechsel NACH einem echten Desktop-Rebuild: neues
    // generatedAt, ein komplett unabhängiger neuer Tausch (Fr→Sa) — der ursprünglich
    // zurückgesetzte Di-Tausch ist längst sauber, aber es existiert wieder IRGENDEIN Shift
    // in der Woche (der Bug aus dem Review prüfte fälschlich genau das).
    await act(async () => { root.unmount() })
    root = createRoot(container)
    const newGeneratedAt = new Date().toISOString()
    const planV2: SyncedPlan = {
      ...buildPlan([
        { tag: 'Sa', typ: 'Lang', km: 20, vorgabe: 'lang', struktur: '20km locker', dauer: '110 min', hinweis: 'Salz mitnehmen', original_tag: 'Fr' },
      ]),
      generatedAt: newGeneratedAt,
    }
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(planV2, { [weekStart]: { Fr: 'Sa' } }))

    await mount()

    const text = container.textContent ?? ''

    const saRow = Array.from(container.querySelectorAll('.session-row')).find(
      row => row.querySelector('.session-day')?.textContent === 'Sa'
    )
    expect(saRow?.textContent).toContain('Lang')
    expect(text).toContain('↻ verschoben')

    // Der gepushte Reset wartet nicht mehr und verdeckt den neuen Tausch nicht; der ist zurücksetzbar.
    expect(isWeekOverridePending(weekStart)).toBe(false)
    expect(text).toContain('Zurücksetzen')
  })

  it('Fall H (T-260 P-06): Desktop hat die Woche zurückgesetzt (weekOverrides ohne Woche), lokaler Tausch nicht pending → Tausch verschwindet', async () => {
    localStorage.setItem(`week_override_${weekStart}`, JSON.stringify([{ originalDay: 'Di', currentDay: 'Mi' }]))
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, {}))

    await mount()

    const text = container.textContent ?? ''
    expect(text).not.toContain('↻ verschoben')
    expect(text).not.toContain('Zurücksetzen')
    const row = Array.from(container.querySelectorAll('.session-row')).find(r => r.textContent?.includes('Easy'))
    expect(row!.querySelector('.session-day')?.textContent).toBe('Di')
  })

  it('Fall I (T-260 P-06): Tausch ohne Token/offline bleibt pending und überlebt den nächsten Sync ohne Remote-Eintrag', async () => {
    ;(hasToken as unknown as Mock).mockReturnValue(false)
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, {}))
    await mount()

    const swapBtn = container.querySelector('.swap-btn') as HTMLButtonElement
    await act(async () => { swapBtn.click() })
    const miBtn = Array.from(container.querySelectorAll('.day-pick-btn')).find(b => b.textContent?.includes('Mi')) as HTMLButtonElement
    await act(async () => { miBtn.click(); await Promise.resolve() })
    expect(isWeekOverridePending(weekStart)).toBe(true)

    await act(async () => { root.unmount() })
    root = createRoot(container)
    await mount()
    const row = Array.from(container.querySelectorAll('.session-row')).find(r => r.textContent?.includes('Easy'))
    expect(row!.querySelector('.session-day')?.textContent).toBe('Mi')
    expect(container.textContent).toContain('↻ verschoben')
  })

  it('Fall J (T-260 Fix-Loop 1/2, Bug 3): echtes fetchSync/pushSync gegen Fake-GitHub — Remount < 60 s nach Push → Tausch bleibt; zweiter Tausch verliert den ersten nicht', async () => {
    // Echte githubSync-Implementierung (inkl. 60-s-Cache) statt Mock: genau der Cache ist Bug 3.
    const actual = await vi.importActual<typeof import('../lib/githubSync')>('../lib/githubSync')
    localStorage.setItem('github_sync_token', 'test-token')
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
      { tag: 'Do', typ: 'Tempo', km: 10, vorgabe: 'zügig', struktur: '3x2km', dauer: '55 min', hinweis: 'warm', original_tag: 'Do' },
    ])
    let remote: { data: SyncData; sha: string } = { data: { plan, weekOverrides: {} }, sha: 'sha-0' }
    let puts = 0
    const lastPut: { data?: SyncData } = {}
    const enc = (d: SyncData) => btoa(unescape(encodeURIComponent(JSON.stringify(d))))
    const dec = (b64: string) => JSON.parse(decodeURIComponent(escape(atob(b64)))) as SyncData
    vi.stubGlobal('fetch', vi.fn(async (_url: string, opts?: RequestInit) => {
      if (opts?.method === 'PUT') {
        const body = JSON.parse(String(opts.body))
        remote = { data: dec(body.content), sha: `sha-${++puts}` }
        lastPut.data = remote.data
        return { ok: true, status: 200, json: async () => ({ content: { sha: remote.sha } }) }
      }
      return { ok: true, status: 200, json: async () => ({ sha: remote.sha, content: enc(remote.data) }) }
    }))
    ;(hasToken as unknown as Mock).mockReturnValue(true)
    ;(fetchSync as unknown as Mock).mockImplementation(actual.fetchSync)
    ;(pushSync as unknown as Mock).mockImplementation(actual.pushSync)
    try {
      await mount()
      const easyRow = () => Array.from(container.querySelectorAll('.session-row')).find(r => r.textContent?.includes('Easy'))!
      await act(async () => { (easyRow().querySelector('.swap-btn') as HTMLButtonElement).click() })
      const miBtn = Array.from(container.querySelectorAll('.day-pick-btn')).find(b => b.textContent?.includes('Mi')) as HTMLButtonElement
      await act(async () => { miBtn.click(); for (let i = 0; i < 20; i++) await Promise.resolve() })
      expect(puts).toBe(1)

      // Tab-Wechsel < 60 s: fetchSync() (ohne force) bedient sich aus dem Cache
      await act(async () => { root.unmount() })
      root = createRoot(container)
      await mount()
      expect(easyRow().querySelector('.session-day')?.textContent).toBe('Mi')

      const tempoRow = Array.from(container.querySelectorAll('.session-row')).find(r => r.textContent?.includes('Tempo'))!
      await act(async () => { (tempoRow.querySelector('.swap-btn') as HTMLButtonElement).click() })
      const frBtn = Array.from(container.querySelectorAll('.day-pick-btn')).find(b => b.textContent?.includes('Fr')) as HTMLButtonElement
      await act(async () => { frBtn.click(); for (let i = 0; i < 20; i++) await Promise.resolve() })
      expect(puts).toBe(2)
      expect(lastPut.data?.weekOverrides?.[weekStart]).toEqual({ Di: 'Mi', Do: 'Fr' })
    } finally {
      ;(fetchSync as unknown as Mock).mockReset()
      ;(pushSync as unknown as Mock).mockReset()
      vi.unstubAllGlobals()
    }
  })

  it('Fall K (T-260 Fix-Loop 2, Probe P1): Tausch erfolgreich gepusht → Desktop setzt Woche zurück → Tausch weg, Woche nicht mehr pending (kein Re-Push über den Desktop)', async () => {
    ;(hasToken as unknown as Mock).mockReturnValue(true)
    ;(pushSync as unknown as Mock).mockResolvedValue(undefined)
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, {}))
    await mount()
    await act(async () => { (container.querySelector('.swap-btn') as HTMLButtonElement).click() })
    const miBtn = Array.from(container.querySelectorAll('.day-pick-btn')).find(b => b.textContent?.includes('Mi')) as HTMLButtonElement
    await act(async () => { miBtn.click(); for (let i = 0; i < 5; i++) await Promise.resolve() })
    expect(pushSync).toHaveBeenCalled()

    // Abends am Desktop: "Tausche zurücksetzen" poppt die Woche → nächster PWA-Start sieht {}
    await act(async () => { root.unmount() })
    root = createRoot(container)
    await mount()
    const row = Array.from(container.querySelectorAll('.session-row')).find(r => r.textContent?.includes('Easy'))!
    expect(row.querySelector('.session-day')?.textContent).toBe('Di')
    expect(isWeekOverridePending(weekStart)).toBe(false)
    expect(pendingWeekOverrideMaps()).toEqual({})
  })
})

// ── buildSettingsPushPayload (T-221) ─────────────────────────────────────────
// The settings-recompute push (fired when plan-relevant inputs change) used to nest
// `settings.vdot`/`settings.event1`/`settings.event2` into the pushed SyncData — dead weight:
// grep across src/ AND the Trainingscoach repo (github_sync.py/app.py/coach.py) found zero
// readers of those keys under either name. `planRecomputeRequested` is the only signal Desktop
// actually consumes. Extracted as a pure function (used both as the immediate payload builder
// and as the 409-retry rebuildFn) so the shape is unit-testable without mounting the component.
describe('buildSettingsPushPayload (T-221)', () => {
  const base: SyncData = { settings: { name: 'Philipp' }, lastDevice: 'streamlit' }

  it('sets planRecomputeRequested: true', () => {
    expect(buildSettingsPushPayload(base).planRecomputeRequested).toBe(true)
  })

  it('does not add a settings.vdot key', () => {
    const payload = buildSettingsPushPayload(base)
    expect(payload.settings).not.toHaveProperty('vdot')
  })

  it('does not add a settings.event1 or settings.event2 key', () => {
    const payload = buildSettingsPushPayload(base)
    expect(payload.settings).not.toHaveProperty('event1')
    expect(payload.settings).not.toHaveProperty('event2')
  })

  it('leaves the rest of base untouched (spread, not a full replacement)', () => {
    const payload = buildSettingsPushPayload(base)
    expect(payload.settings).toEqual({ name: 'Philipp' })
    expect(payload.lastDevice).toBe('streamlit')
  })
})

describe('TodayWorkout — optionale Läufe (T-354)', () => {
  const s = (tag: string, km: number, optional?: boolean) => ({
    tag, original_tag: tag, typ: 'Easy', km, vorgabe: 'v', struktur: 's', dauer: '30 min', hinweis: 'h', ...(optional ? { optional } : {}),
  }) as SyncedPlanSession
  const zeige = async (sessions: SyncedPlanSession[]) => {
    const p = buildPlan(sessions)
    p.weeks[0].phase = 'Urlaub 🏝️'
    ;(fetchSync as Mock).mockResolvedValue(syncResult(p))
    await mount()
  }

  it('kennzeichnet sie und nimmt sie aus dem Wochen-Soll', async () => {
    await zeige([s('Mo', 10), s('Di', 5, true)])
    expect(container.textContent).toContain('Reise, Laufen optional')
    expect(container.querySelector('.planned-km')!.textContent).toBe('10 km geplant diese Woche, dazu bis 30 km optional')
    expect([...container.querySelectorAll('.session-row')].slice(0, 2).map(r => r.textContent!.includes('optional'))).toEqual([false, true])
  })

  it('ohne optionale Einheit unverändert', async () => {
    await zeige([s('Mo', 10)])
    expect(container.querySelector('.planned-km')!.textContent).toBe('40 km geplant diese Woche')
    expect(container.textContent).not.toContain('optional')
  })
})
