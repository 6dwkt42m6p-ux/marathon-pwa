// T-158(b): isUsingDefaultSettings — Erststart-Erkennung (pure localStorage check)
// Test-first: rot zuerst, grün nach Impl.
// T-170: safeSetItem + Rückgabewert-Härtung ungeschützter setItem-Aufrufe (Folgebefund zu T-163).

import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  isUsingDefaultSettings, saveSettings, loadSettings,
  safeSetItem, saveNote, loadNote, registerEvictCallback, STORAGE_WARNING_KEY,
  resolvePreRaceEnabled, mergeSettingsForPush, mergeRemoteSettings,
  resolveRaceTargets,
} from './storage'
import { vdotFromRace } from './vdot'
import { localISODate } from './strava'

// jsdom environment provides localStorage

describe('isUsingDefaultSettings — T-158(b)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns true when coach_settings is absent (fresh install)', () => {
    // localStorage is cleared in beforeEach → no key present
    expect(isUsingDefaultSettings()).toBe(true)
  })

  it('returns false after settings are saved (user has configured the app)', () => {
    const s = loadSettings()
    saveSettings(s)  // persists coach_settings
    expect(isUsingDefaultSettings()).toBe(false)
  })

  it('returns false even if saved vdot matches the default value (key presence counts)', () => {
    // DEFAULTS.vdot=47.9 — if user explicitly saves that value, it's still "configured"
    const s = { ...loadSettings(), vdot: 47.9 }
    saveSettings(s)
    expect(isUsingDefaultSettings()).toBe(false)
  })
})

// ── T-170: safeSetItem + hardened call sites ────────────────────────────────
// Gotcha (T-163): jsdom Storage.prototype.setItem-Spy ist zuverlässiger als das
// localStorage.setItem-Mock direkt — hier konsequent genutzt.

describe('safeSetItem — T-170', () => {
  beforeEach(() => { localStorage.clear(); registerEvictCallback(() => {}) })

  it('successful write → true, no warning flag', () => {
    const ok = safeSetItem('some_key', 'value')
    expect(ok).toBe(true)
    expect(localStorage.getItem('some_key')).toBe('value')
    expect(localStorage.getItem(STORAGE_WARNING_KEY)).toBeNull()
  })

  it('quota error, evict callback frees space → retry succeeds, true', () => {
    let attempt = 0
    let evictCalled = false
    const origSetItem = Storage.prototype.setItem.bind(localStorage)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'some_key') {
        attempt++
        if (attempt === 1) throw new DOMException('QuotaExceededError', 'QuotaExceededError')
      }
      origSetItem(key, value)
    })
    registerEvictCallback(() => { evictCalled = true })

    const ok = safeSetItem('some_key', 'value')
    vi.restoreAllMocks()

    expect(ok).toBe(true)
    expect(evictCalled).toBe(true)
    expect(localStorage.getItem('some_key')).toBe('value')
  })

  it('quota error persists after evict+retry → false, STORAGE_WARNING_KEY set, never throws', () => {
    const origSetItem = Storage.prototype.setItem.bind(localStorage)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'some_key') throw new DOMException('QuotaExceededError', 'QuotaExceededError')
      origSetItem(key, value)
    })
    registerEvictCallback(() => { /* nothing to evict, still full */ })

    let threw = false
    let ok = true
    try { ok = safeSetItem('some_key', 'value') } catch { threw = true }
    vi.restoreAllMocks()

    expect(threw).toBe(false)
    expect(ok).toBe(false)
    expect(localStorage.getItem(STORAGE_WARNING_KEY)).not.toBeNull()
  })
})

// T-170: echter Datenverlust-Pfad — Notiz speichern bei voller Quota, Aufrufer erfährt davon
// (Kern des Tickets: Rückgabewert auswerten statt Erfolg vortäuschen).
describe('saveNote — T-170 quota hardening', () => {
  beforeEach(() => { localStorage.clear(); registerEvictCallback(() => {}) })

  it('successful save → true, note persisted', () => {
    const ok = saveNote(42, 'Guter Lauf', 4)
    expect(ok).toBe(true)
    expect(loadNote(42)?.text).toBe('Guter Lauf')
  })

  it('quota exhausted (unhealable) → returns false, note NOT silently lost-looking — caller can detect failure', () => {
    const origSetItem = Storage.prototype.setItem.bind(localStorage)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'note_42') throw new DOMException('QuotaExceededError', 'QuotaExceededError')
      origSetItem(key, value)
    })
    registerEvictCallback(() => { /* nothing helps — storage genuinely full */ })

    let threw = false
    let ok = true
    try { ok = saveNote(42, 'Verlorene Notiz', 5) } catch { threw = true }
    vi.restoreAllMocks()

    expect(threw).toBe(false)
    expect(ok).toBe(false)
    // The note was NOT persisted — a caller that ignores the return value would show
    // a false "gespeichert" confirmation while the data never made it to storage.
    expect(loadNote(42)).toBeNull()
    expect(localStorage.getItem(STORAGE_WARNING_KEY)).not.toBeNull()
  })
})

// ── resolvePreRaceEnabled — T-182 Phase B ────────────────────────────────────
// preRaceEnabled used to be an orphaned toggle (saved + shown, never evaluated — B4 in T-182).
// It is now desktop-controlled via the sync `settings` block written by Streamlit (T-182 Phase
// A). These tests pin the resolution order: sync wins when present + boolean, local value is
// the fallback for older sync.json (no block yet) — must never regress.
describe('resolvePreRaceEnabled — T-182 Phase B', () => {
  it('no sync settings block (null) → local value applies', () => {
    expect(resolvePreRaceEnabled(true, null)).toBe(true)
    expect(resolvePreRaceEnabled(false, null)).toBe(false)
  })

  it('sync settings block present but preRaceEnabled key absent → local value applies', () => {
    expect(resolvePreRaceEnabled(true, {})).toBe(true)
    expect(resolvePreRaceEnabled(false, { raceDate1: '2026-10-11' })).toBe(false)
  })

  it('sync settings has preRaceEnabled=true → overrides local false', () => {
    expect(resolvePreRaceEnabled(false, { preRaceEnabled: true })).toBe(true)
  })

  it('sync settings has preRaceEnabled=false → overrides local true', () => {
    expect(resolvePreRaceEnabled(true, { preRaceEnabled: false })).toBe(false)
  })

  it('sync preRaceEnabled with wrong type (non-boolean) → ignored, local value applies', () => {
    // Defensive: sync.json is untyped JSON on the wire, a malformed value must not crash
    // or be silently coerced (e.g. a stringly-typed "false" is truthy in JS).
    expect(resolvePreRaceEnabled(true, { preRaceEnabled: 'false' as unknown })).toBe(true)
    expect(resolvePreRaceEnabled(false, { preRaceEnabled: null })).toBe(false)
  })
})

// ── mergeSettingsForPush — T-182 Phase B review fix (Bug 1) ─────────────────
// Settings.tsx: handleSave() used to push the entire local `s` state as a full replacement
// for the sync `settings` block. A stale local preRaceEnabled could silently overwrite a
// fresh Desktop `false` — violating the "PWA checkbox is read-only, Desktop is SSoT" design
// decision (User-Entscheidung #2). preRaceEnabled must always resolve from base.settings when
// present; every other key (e.g. raceDate1/raceDate2 — still user-editable date pickers in the
// PWA, NOT desktop-authoritative) must come from the local edit.
describe('mergeSettingsForPush — T-182 Phase B review fix (Bug 1)', () => {
  it('stale local preRaceEnabled=true does not overwrite fresh Desktop preRaceEnabled=false', () => {
    const local = { ...loadSettings(), preRaceEnabled: true }
    const base = { preRaceEnabled: false, raceDate1: null, raceDate2: '2027-04-25' }
    const merged = mergeSettingsForPush(local, base)
    expect(merged.preRaceEnabled).toBe(false)
  })

  it('stale local preRaceEnabled=false does not suppress a fresh Desktop preRaceEnabled=true', () => {
    const local = { ...loadSettings(), preRaceEnabled: false }
    const base = { preRaceEnabled: true }
    const merged = mergeSettingsForPush(local, base)
    expect(merged.preRaceEnabled).toBe(true)
  })

  it('no base.settings (older sync.json, no Phase A push yet) → local preRaceEnabled applies', () => {
    const local = { ...loadSettings(), preRaceEnabled: false }
    const merged = mergeSettingsForPush(local, null)
    expect(merged.preRaceEnabled).toBe(false)
  })

  it('other locally edited fields (raceDate1/raceDate2/vdot) come from the local edit, not base', () => {
    // raceDate1/raceDate2 remain PWA-user-editable date pickers (Settings.tsx renders them
    // enabled, unlike the disabled preRaceEnabled checkbox) — only preRaceEnabled is
    // desktop-authoritative per User-Entscheidung #2.
    const local = { ...loadSettings(), raceDate1: '2026-11-01', vdot: 50 }
    const base = { raceDate1: '2026-10-11', vdot: 47.9, preRaceEnabled: true }
    const merged = mergeSettingsForPush(local, base)
    expect(merged.raceDate1).toBe('2026-11-01')
    expect(merged.vdot).toBe(50)
  })
})

// ── mergeRemoteSettings — T-182 Phase B review fix (Bug 2) ──────────────────
// App.tsx startup merge used to blindly spread `data.settings` over local AppSettings and cast
// the result. `raceDate1: null` (Event 1 disabled on the Desktop, T-182 Phase A) landed
// unchanged in the non-nullable AppSettings.raceDate1 and got persisted — VdotPaces.tsx then
// computed `new Date(null)` = epoch, silently showing "0 Wochen bis Rennen".
describe('mergeRemoteSettings — T-182 Phase B review fix (Bug 2)', () => {
  it('remote raceDate1: null does not overwrite the local (non-nullable) raceDate1', () => {
    const local = { ...loadSettings(), raceDate1: '2026-10-11' }
    const merged = mergeRemoteSettings(local, { raceDate1: null, preRaceEnabled: false })
    expect(merged.raceDate1).toBe('2026-10-11')
  })

  it('raceDate1: null does not corrupt hmWeeks into an epoch-derived 0 (T-182 review repro)', () => {
    // Relativ zu heute (P-01): ein fixes Datum wurde zur Zeitbombe, sobald es < 1 Woche entfernt war.
    const future = new Date(); future.setDate(future.getDate() + 60)
    const futureISO = localISODate(future)
    const local = { ...loadSettings(), raceDate1: futureISO }
    const merged = mergeRemoteSettings(local, { raceDate1: null })
    const weeksUntil = Math.floor((new Date(merged.raceDate1).getTime() - Date.now()) / (7 * 24 * 3600 * 1000))
    expect(weeksUntil).toBeGreaterThan(0)
  })

  it('remote non-null raceDate1 overrides the local value (normal Desktop-wins case)', () => {
    const local = { ...loadSettings(), raceDate1: '2026-10-11' }
    const merged = mergeRemoteSettings(local, { raceDate1: '2026-11-01' })
    expect(merged.raceDate1).toBe('2026-11-01')
  })

  it('remote preRaceEnabled: false (a real, non-null boolean) is applied, not stripped', () => {
    const local = { ...loadSettings(), preRaceEnabled: true }
    const merged = mergeRemoteSettings(local, { preRaceEnabled: false })
    expect(merged.preRaceEnabled).toBe(false)
  })

  it('no remote settings (null/undefined) → local settings unchanged', () => {
    const local = { ...loadSettings(), raceDate1: '2026-10-11' }
    expect(mergeRemoteSettings(local, null)).toEqual(local)
    expect(mergeRemoteSettings(local, undefined)).toEqual(local)
  })

  // T-221: TodayWorkout.tsx used to push nested `event1`/`event2` (and a duplicate `vdot`) into
  // the sync `settings` block. mergeRemoteSettings used to spread ANY remote key over local —
  // those foreign keys landed as extra properties on the persisted AppSettings object in
  // localStorage. An allowlist (mirroring the AppSettings interface) stops that regardless of
  // what a future/legacy remote settings blob contains.
  it('a foreign key not in AppSettings (e.g. leftover "event1" object from an old sync.json) is dropped, known fields still merge', () => {
    const local = { ...loadSettings(), raceDate1: '2026-10-11' }
    const remote = {
      raceDate1: '2026-11-01',
      event1: { date: '2026-10-11', dist: 'Halbmarathon (21.1 km)' },
      foo: 1,
    }
    const merged = mergeRemoteSettings(local, remote) as unknown as Record<string, unknown>
    expect(merged.raceDate1).toBe('2026-11-01')
    expect(merged).not.toHaveProperty('event1')
    expect(merged).not.toHaveProperty('foo')
  })
})

describe('saveSettings — T-170 quota hardening', () => {
  beforeEach(() => { localStorage.clear(); registerEvictCallback(() => {}) })

  it('successful save → true', () => {
    expect(saveSettings(loadSettings())).toBe(true)
  })

  it('quota exhausted → false, settings not overwritten, no throw', () => {
    const origSetItem = Storage.prototype.setItem.bind(localStorage)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'coach_settings') throw new DOMException('QuotaExceededError', 'QuotaExceededError')
      origSetItem(key, value)
    })
    registerEvictCallback(() => {})

    let threw = false
    let ok = true
    try { ok = saveSettings({ ...loadSettings(), vdot: 60 }) } catch { threw = true }
    vi.restoreAllMocks()

    expect(threw).toBe(false)
    expect(ok).toBe(false)
  })
})

// ── resolveRaceTargets — T-220 ───────────────────────────────────────────────
// VdotPaces.tsx used to evaluate the target VDOT against hardcoded constants
// (vdotFromRace(21097, 89*60+59) / vdotFromRace(42195, 179*60+59)) instead of the athlete's
// actual profile target time entered on the Desktop. Desktop now writes raceTargetSec1/
// raceTargetSec2 (seconds, int; raceTargetSec1: null when Event 1 is disabled, T-220 AC 1) into
// the sync `settings` block. This resolver reads them with a fallback to the old hardcoded
// constants for older sync.json snapshots (pre-T-220, no keys yet) — same resolution pattern as
// resolvePreRaceEnabled above. Whether the Event-1 card renders at all is decided separately by
// `resolvePreRaceEnabled`/`preRaceActive` in VdotPaces.tsx (Desktop already signals "no Event 1"
// via preRaceEnabled: false) — this resolver's only job is to never hand a non-number target
// time to vdotFromRace, so it falls back rather than propagating null.
describe('resolveRaceTargets — T-220', () => {
  it('no sync settings block (null) → falls back to the old hardcoded constants', () => {
    const r = resolveRaceTargets(null)
    expect(r.event1.sec).toBe(89 * 60 + 59)
    expect(r.event2.sec).toBe(179 * 60 + 59)
  })

  it('sync settings present but keys absent (pre-T-220 snapshot) → falls back to constants', () => {
    const r = resolveRaceTargets({ raceDate1: '2026-10-11' })
    expect(r.event1.sec).toBe(89 * 60 + 59)
    expect(r.event2.sec).toBe(179 * 60 + 59)
  })

  it('raceTargetSec1/raceTargetSec2 present → used verbatim (both int seconds)', () => {
    const r = resolveRaceTargets({ raceTargetSec1: 5400, raceTargetSec2: 10740 })
    expect(r.event1.sec).toBe(5400)
    expect(r.event2.sec).toBe(10740)
  })

  it('T-343: zwei Marathons — Distanz und Titel folgen raceType, ohne Angabe HM/Marathon', () => {
    const two = resolveRaceTargets({ raceTargetSec1: 10740, raceTargetSec2: 10740, raceType1: 'marathon', raceType2: 'marathon' })
    expect(two.event1).toEqual({ sec: 10740, distM: 42195, label: 'Marathon', title: 'Sub 2:59h Marathon' })
    expect(two.event1).toEqual(two.event2)
    const old = resolveRaceTargets({ raceTargetSec1: 5400, raceTargetSec2: 10740, raceType1: null })
    expect([old.event1.distM, old.event2.distM]).toEqual([21097, 42195])
  })

  it('raceTargetSec1: null (Event 1 disabled on the Desktop, T-220 AC 1) → falls back, does not throw/NaN', () => {
    const r = resolveRaceTargets({ raceTargetSec1: null, raceTargetSec2: 10740 })
    expect(r.event1.sec).toBe(89 * 60 + 59)
    expect(Number.isFinite(r.event1.sec)).toBe(true)
  })

  it('malformed non-number value → ignored, falls back (defensive against untyped sync JSON)', () => {
    const r = resolveRaceTargets({ raceTargetSec2: '10740' as unknown })
    expect(r.event2.sec).toBe(179 * 60 + 59)
  })

  it('card title is derived from the target time, not hardcoded (golden T-220: 10740s = 2:59:00 exactly)', () => {
    const r = resolveRaceTargets({ raceTargetSec2: 10740 })
    expect(r.event2.title).toBe('Sub 2:59h Marathon')
  })

  it('card title rounds up to the next full minute, matching the old hardcoded "Sub 1:30h"/"Sub 3:00h" strings', () => {
    // 89*60+59 = 1h29m59s must still render as "Sub 1:30h Halbmarathon" (old fallback string,
    // regression guard), 179*60+59 = 2h59m59s must still render as "Sub 3:00h Marathon" — both
    // titles keep the existing "...h ..." suffix format used before T-220.
    const r = resolveRaceTargets(null)
    expect(r.event1.title).toBe('Sub 1:30h Halbmarathon')
    expect(r.event2.title).toBe('Sub 3:00h Marathon')
  })

  // T-220 Fix-Loop 1 (Review): `raceTargetSec2 <= 0` is reachable via the Desktop UI —
  // `st.number_input("Ziel h/min/sek", 0, ...)` allows all three fields to be 0, so a user CAN
  // set a 0:00:00 target time. The Desktop itself guards this in `safe_vdot()` (`time_sec <= 0 →
  // None`) but `build_managed_settings()` writes the raw 0 into the sync payload unfiltered.
  // Without a lower-bound guard here, `vdotFromRace(dist, 0)` returns `Infinity` (division by
  // zero inside the VDOT formula) — not a crash, but a real, reachable UX defect ("+Infinity
  // VDOT in X Wochen. Physiologisch kaum erreichbar.").
  it('raceTargetSec2 = 0 (reachable via Desktop UI: Ziel 0h 0min 0sek) → falls back, not 0/Infinity', () => {
    const r = resolveRaceTargets({ raceTargetSec2: 0 })
    expect(r.event2.sec).toBe(179 * 60 + 59)
  })

  it('raceTargetSec1 = 0 → falls back, not 0', () => {
    const r = resolveRaceTargets({ raceTargetSec1: 0, raceTargetSec2: 10740 })
    expect(r.event1.sec).toBe(89 * 60 + 59)
  })

  it('negative raceTargetSec2 → falls back, not passed through', () => {
    const r = resolveRaceTargets({ raceTargetSec2: -100 })
    expect(r.event2.sec).toBe(179 * 60 + 59)
  })

  it('NaN raceTargetSec2 → falls back (already covered by isFinite, regression guard)', () => {
    const r = resolveRaceTargets({ raceTargetSec2: NaN })
    expect(r.event2.sec).toBe(179 * 60 + 59)
  })

  it('sec <= 0 never reaches vdotFromRace as Infinity/NaN (end-to-end guard, not just the resolver)', () => {
    const r = resolveRaceTargets({ raceTargetSec2: 0 })
    const targetVdot = vdotFromRace(42195, r.event2.sec)
    expect(Number.isFinite(targetVdot)).toBe(true)
  })
})

// T-220 Fix-Loop 1 (Review AC 3): the golden-parity test required by AC 3 was missing — the
// resolver tests above only asserted `sec`/`title`, never the VDOT value the app actually shows
// on the FeasCard. This wires the actual AC: `raceTargetSec2 = 10740` fed through the same
// `vdotFromRace()` the component calls must match `coach.vdot_from_race(42195, 10740)` (Python
// golden value, T-194-style golden pair). Mirrored in
// tests/test_coach_common.py::test_t220_golden_target_vdot (Trainingscoach repo).
describe('T-220 Golden-Parität: vdotFromRace(42195, raceTargetSec2) ↔ coach.vdot_from_race', () => {
  it('raceTargetSec2 = 10740 → Ziel-VDOT identisch zu coach.vdot_from_race(42195, 10740) = 53.881819724935866 (±0.1)', () => {
    const r = resolveRaceTargets({ raceTargetSec2: 10740 })
    const targetVdot = vdotFromRace(42195, r.event2.sec)
    expect(Math.abs(targetVdot - 53.881819724935866)).toBeLessThan(0.1)
  })
})
