// T-217/T-260: Wochen-Tausch übersteht Neuaufbau und Desktop-Sync (Fälle A–K).
// T-352: aus der alten Ansicht auf den Wochenplan übertragen; T-221/T-354 liegen in syncActions.test bzw. Plan.test.
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Plan from './Plan'
import { einheitTitel } from '../../lib/einheitText'
import { parseHash, type Route } from '../shell/route'
import type { BereichProps } from '../shell/types'
import { mondayOf, localISODate } from '../../lib/strava'
import type { AppSettings } from '../../lib/storage'
import { markWeekOverridePending, isWeekOverridePending, pendingWeekOverrideMaps } from '../../lib/storage'
import type { SyncData, SyncedPlan, SyncedPlanSession } from '../../lib/githubSync'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../lib/githubSync', async () => {
  const actual = await vi.importActual<typeof import('../../lib/githubSync')>('../../lib/githubSync')
  return {
    ...actual,
    hasToken: vi.fn(() => false),
    fetchSync: vi.fn(),
    pushSync: vi.fn(),
  }
})

import { fetchSync, hasToken, pushSync } from '../../lib/githubSync'

// Fester Montag: im Wochenplan lassen sich nur heutige und kommende Tage verschieben.
const JETZT = new Date('2026-12-14T12:00:00')
const weekStart = localISODate(mondayOf(JETZT))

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
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(JETZT)
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function Rahmen() {
  const [route, setRoute] = useState<Route>(() => parseHash('#/plan/2026-W51'))
  const props = {
    settings: baseSettings, activitiesVersion: 0, effectiveVdot: 48, syncedFtp: null, syncedThreshold: null,
    route, gehe: (r: Route) => setRoute(r), schliesse: () => setRoute(parseHash('#/plan/2026-W51')),
  } as unknown as BereichProps
  return <Plan {...props} />
}

async function mount() {
  await act(async () => { root.render(<Rahmen />) })
  await act(async () => { await Promise.resolve() })
}
const titel = (typ: string) => einheitTitel({ tag: 'Mo', typ, km: 8, vorgabe: '', struktur: '', dauer: '', hinweis: '' })
const eintrag = (typ: string) => [...container.querySelectorAll('.mc-eintrag')]
  .find(e => e.querySelector('.mc-eintrag-titel')?.textContent === titel(typ))
const tagVon = (typ: string) => eintrag(typ)?.closest('[data-tag]')?.getAttribute('data-tag')
const marker = () => [...container.querySelectorAll('.mc-eintrag .mc-marker')].filter(m => m.textContent === 'verschoben').length
const ruht = (tag: string) => !container.querySelector(`[data-tag="${tag}"] button.mc-eintrag`)
const reset = () => [...document.querySelectorAll('button')].find(b => b.textContent === 'Alle Verschiebungen zurücksetzen')
async function swap(typ: string, ziel: string, ticks = 5) {
  await act(async () => { (eintrag(typ) as HTMLElement).click() })
  const knopf = [...document.querySelectorAll('.mc-tagwahl button')].find(b => b.textContent === ziel) as HTMLElement
  await act(async () => { knopf.click(); for (let i = 0; i < ticks; i++) await Promise.resolve() })
}
async function neustart() {
  await act(async () => { root.unmount() })
  root = createRoot(container)
  await mount()
}

describe('Wochenplan — T-217 day-swap persists across reload', () => {
  it('Fall A: override already applied by Desktop (tag shifted, original_tag set, weekOverrides has it) → marker + reset shown, session at Mi, not shifted a second time', async () => {
    localStorage.setItem(`week_override_${weekStart}`, JSON.stringify([{ originalDay: 'Di', currentDay: 'Mi' }]))
    const plan = buildPlan([
      { tag: 'Mi', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, { [weekStart]: { Di: 'Mi' } }))

    await mount()

    expect(marker()).toBe(1)
    expect(reset()).toBeTruthy()
    expect(tagVon('Easy')).toBe('Mi')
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

    expect(marker()).toBe(1)
    expect(tagVon('Easy')).toBe('Mi')
    // Di ist jetzt frei — die Einheit ist weggezogen.
    expect(ruht('Di')).toBe(true)
  })

  it('Fall C: old sync.json without original_tag, no overrides at all → no marker, no reset button', async () => {
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, undefined))

    await mount()

    expect(tagVon('Easy')).toBe('Di')
    expect(marker()).toBe(0)
    expect(reset()).toBeUndefined()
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

    // Beide Einheiten tragen die Markierung und stehen auf dem vom Desktop gebauten Tag.
    expect(marker()).toBe(2)
    expect(reset()).toBeTruthy()
    expect([tagVon('Lauf A'), tagVon('Lauf B')]).toEqual(['So', 'Do'])
  })

  it('Fall E: Zurücksetzen auf Desktop-gebautem Tausch → Anzeige sofort auf Original-Tag, Push-Payload leer', async () => {
    ;(hasToken as unknown as Mock).mockReturnValue(true)
    ;(pushSync as unknown as Mock).mockResolvedValue(undefined)
    const plan = buildPlan([
      { tag: 'Mi', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, { [weekStart]: { Di: 'Mi' } }))

    await mount()

    expect(tagVon('Easy')).toBe('Mi')
    await act(async () => { reset()!.click(); await Promise.resolve(); await Promise.resolve() })

    // T-333: gilt sofort überall; der Push ist durch, also wartet nichts mehr.
    expect(isWeekOverridePending(weekStart)).toBe(false)
    expect(marker()).toBe(0)
    expect(reset()).toBeUndefined()
    expect(tagVon('Easy')).toBe('Di')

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

    expect(tagVon('Easy')).toBe('Di')
    expect(reset()).toBeUndefined()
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
    await act(async () => {
      reset()!.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    // T-333: ohne Pending-Hinweis; der Reset ist sofort sichtbar.
    expect(marker()).toBe(0)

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

    expect(tagVon('Lang')).toBe('Sa')
    expect(marker()).toBe(1)

    // Der gepushte Reset wartet nicht mehr und verdeckt den neuen Tausch nicht; der ist zurücksetzbar.
    expect(isWeekOverridePending(weekStart)).toBe(false)
    expect(reset()).toBeTruthy()
  })

  it('Fall H (T-260 P-06): Desktop hat die Woche zurückgesetzt (weekOverrides ohne Woche), lokaler Tausch nicht pending → Tausch verschwindet', async () => {
    localStorage.setItem(`week_override_${weekStart}`, JSON.stringify([{ originalDay: 'Di', currentDay: 'Mi' }]))
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, {}))

    await mount()

    expect(marker()).toBe(0)
    expect(reset()).toBeUndefined()
    expect(tagVon('Easy')).toBe('Di')
  })

  it('Fall I (T-260 P-06): Tausch ohne Token/offline bleibt pending und überlebt den nächsten Sync ohne Remote-Eintrag', async () => {
    ;(hasToken as unknown as Mock).mockReturnValue(false)
    const plan = buildPlan([
      { tag: 'Di', typ: 'Easy', km: 8, vorgabe: 'locker', struktur: '8km locker', dauer: '45 min', hinweis: 'ruhig starten', original_tag: 'Di' },
    ])
    ;(fetchSync as unknown as Mock).mockResolvedValue(syncResult(plan, {}))
    await mount()

    await swap('Easy', 'Mi')
    expect(isWeekOverridePending(weekStart)).toBe(true)

    await neustart()
    expect(tagVon('Easy')).toBe('Mi')
    expect(marker()).toBe(1)
  })

  it('Fall J (T-260 Fix-Loop 1/2, Bug 3): echtes fetchSync/pushSync gegen Fake-GitHub — Remount < 60 s nach Push → Tausch bleibt; zweiter Tausch verliert den ersten nicht', async () => {
    // Echte githubSync-Implementierung (inkl. 60-s-Cache) statt Mock: genau der Cache ist Bug 3.
    const actual = await vi.importActual<typeof import('../../lib/githubSync')>('../../lib/githubSync')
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
      await swap('Easy', 'Mi', 20)
      expect(puts).toBe(1)

      // Neuaufbau < 60 s: fetchSync() (ohne force) bedient sich aus dem Cache
      await neustart()
      expect(tagVon('Easy')).toBe('Mi')

      await swap('Tempo', 'Fr', 20)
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
    await swap('Easy', 'Mi')
    expect(pushSync).toHaveBeenCalled()

    // Abends am Desktop: "Tausche zurücksetzen" poppt die Woche → nächster PWA-Start sieht {}
    await neustart()
    expect(tagVon('Easy')).toBe('Di')
    expect(isWeekOverridePending(weekStart)).toBe(false)
    expect(pendingWeekOverrideMaps()).toEqual({})
  })
})
