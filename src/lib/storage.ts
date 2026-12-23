// Inhalt: AppSettings + localStorage-Helfer (inkl. Notizen und weekOverrides).
// Einstieg: safeSetItem (quota-sicher, T-170), loadSettings/saveSettings, mergeSettingsForPush,
//   mergeRemoteSettings, resolvePreRaceEnabled, resolveRaceTargets, load/save/deleteNote,
//   applyRemoteWeekOverrides, subscribe/notifyWeekState, mark/clear/isWeekOverridePending, weekOverridePendingStamp, pendingWeekOverrideMaps, holdWeekOverridePending, isWeekOverrideHeld, swapsToMap, saveWeekMap, effectiveWeekOverrides, sameMap, STORAGE_WARNING_KEY.
// Regeln: neutrale Basis — importiert KEINE andere lib-Datei (Evict per registerEvictCallback).

// ── T-170: quota-safe write helper ──────────────────────────────────────────
// Folgebefund zu T-163: T-163 haertete nur den Activity-Cache + Stream/Laps-Caches gegen
// QuotaExceededError. Alle uebrigen localStorage.setItem-Aufrufe warfen unbehandelt in den
// React-Handler (schlimmster Fall: strava.ts saveTokens() — stiller Logout).
//
// Dependency-Richtung (Zyklus-Vermeidung storage.ts <-> strava.ts): die Evict-Logik fuer
// re-fetchbare Stream-/Laps-Caches lebt in strava.ts (evictAllStreamLapsCaches, T-163), aber
// strava.ts braucht safeSetItem selbst (fuer saveTokens). Ein direkter Import in beide
// Richtungen waere ein Zyklus. Loesung: storage.ts bleibt die "neutrale" Basis (importiert aus
// KEINER anderen lib/-Datei), strava.ts registriert seine Evict-Funktion hier per Callback beim
// Modul-Load (registerEvictCallback(evictAllStreamLapsCaches)). storage.ts kennt strava.ts nie.
let _evictReFetchableCaches: (() => void) | null = null
export function registerEvictCallback(fn: () => void): void {
  _evictReFetchableCaches = fn
}

// T-163: flag key set when all eviction attempts still failed — App shows a storage warning
// banner. Kanonisch hier definiert (vorher dupliziert in strava.ts); strava.ts re-exportiert
// diese drei Symbole unveraendert, damit bestehende Importe (App.tsx, strava.test.ts) stabil
// bleiben.
export const STORAGE_WARNING_KEY = '_strava_storage_warning'

export function getStorageWarning(): string | null {
  try { return localStorage.getItem(STORAGE_WARNING_KEY) }
  catch { return null }
}

export function clearStorageWarning(): void {
  try { localStorage.removeItem(STORAGE_WARNING_KEY) }
  catch { /* iOS private mode */ }
}

// Ablauf: try setItem -> Quota-Fehler -> re-fetchbare Caches evicten (registrierter Callback,
// no-op falls keiner registriert) -> Retry -> erneuter Fehler -> STORAGE_WARNING_KEY setzen,
// false zurueckgeben. Wirft NIE — Aufrufer werten den Rueckgabewert aus statt Erfolg
// vorzutaeuschen (Kern von T-170).
export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    try { _evictReFetchableCaches?.() } catch { /* eviction itself must never throw further */ }
    try {
      localStorage.setItem(key, value)
      return true
    } catch {
      try { localStorage.setItem(STORAGE_WARNING_KEY, '1') } catch { /* iOS private mode */ }
      return false
    }
  }
}

export interface AppSettings {
  vdot:          number
  maxHr:         number
  restHr:        number
  currentWeeklyKm: number
  runsPerWeek:   number
  raceType1:     'hm' | 'marathon'
  raceDate1:     string   // ISO date string
  raceType2:     'hm' | 'marathon'
  raceDate2:     string
  preRaceEnabled: boolean // HM before Marathon
  experience:    'einsteiger' | 'mittel' | 'fortgeschritten'
  name:          string
}

const DEFAULTS: AppSettings = {
  vdot:            47.9,
  maxHr:           190,
  restHr:          50,
  currentWeeklyKm: 50,
  runsPerWeek:     5,
  raceType1:       'hm',
  raceDate1:       '2026-10-11',
  raceType2:       'marathon',
  raceDate2:       '2027-04-18',
  preRaceEnabled:  true,
  experience:      'fortgeschritten',
  name:            '',
}

const KEY = 'coach_settings'

// T-182 Phase B: `preRaceEnabled` used to be an orphaned local toggle (saved, shown, never
// evaluated — B4 in T-182). It is now desktop-controlled: Streamlit writes it into the
// sync.json `settings` block (T-182 Phase A) whenever Event 1 (the prep race) is
// enabled/disabled. Resolution order: sync value wins when the block is present AND carries
// a boolean `preRaceEnabled` key; otherwise the local value applies unchanged — this keeps
// older sync.json snapshots (written before Phase A) from regressing the UI.
export function resolvePreRaceEnabled(
  localValue: boolean,
  syncSettings: Record<string, unknown> | null,
): boolean {
  if (syncSettings && typeof syncSettings['preRaceEnabled'] === 'boolean') {
    return syncSettings['preRaceEnabled']
  }
  return localValue
}

// T-220: `resolveRaceTargets` — VdotPaces.tsx used to evaluate the target VDOT/card titles
// against hardcoded constants (89*60+59 / 179*60+59, i.e. 1:29:59 / 2:59:59) instead of the
// athlete's actual Desktop profile target time. Desktop now writes `raceTargetSec1`/
// `raceTargetSec2` (int seconds; raceTargetSec1: null when Event 1 is disabled) into the sync
// `settings` block (github_sync.build_managed_settings). This resolver mirrors the
// `resolvePreRaceEnabled` pattern above: sync value wins when present AND a finite number,
// otherwise the pre-T-220 hardcoded constant applies (covers both `null`, a missing key on
// older sync.json snapshots, and any malformed/non-number value on the untyped wire format).
//
// Whether the Event-1 card is shown at all is decided separately, by
// `resolvePreRaceEnabled`/`preRaceActive` in VdotPaces.tsx — Desktop already signals "no Event
// 1" via `preRaceEnabled: false` there. This resolver's only job is producing a valid target
// time + title for whichever cards ARE rendered, so it always falls back rather than
// propagating `null` into `vdotFromRace()`.
const FALLBACK_RACE_TARGET_SEC1 = 89 * 60 + 59   // 1:29:59 — pre-T-220 hardcoded HM target
const FALLBACK_RACE_TARGET_SEC2 = 179 * 60 + 59  // 2:59:59 — pre-T-220 hardcoded Marathon target

export interface RaceTarget {
  sec: number
  distM: number   // T-343: aus raceType1/2 des Desktops, sonst HM bzw. Marathon
  label: string   // „Halbmarathon“ | „Marathon“
  title: string
}

export interface RaceTargets {
  event1: RaceTarget
  event2: RaceTarget
}

// T-220 Fix-Loop 1 (Review): `raw > 0` is required, not just `isFinite`. `raceTargetSec2 <= 0`
// is reachable via the Desktop UI (`st.number_input("Ziel h/min/sek", 0, ...)` allows all three
// fields to be 0 → a user can set a 0:00:00 target). The Desktop itself treats that as invalid
// in `safe_vdot()` (`time_sec <= 0 → None`), but `build_managed_settings()` writes the raw value
// unfiltered into the sync payload. Without this guard, `vdotFromRace(dist, 0)` returns
// `Infinity` (division by zero inside the VDOT formula) and a negative value produces a
// nonsensical huge VDOT — both silently reach the FeasCard.
function _resolveTargetSec(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : fallback
}

// Formats a target time as "H:MM", rounding UP to the next full minute — same rounding the old
// hardcoded titles relied on implicitly ("Sub 1:30h" from 1:29:59, "Sub 3:00h" from 2:59:59).
function _fmtRaceTargetTime(sec: number): string {
  const roundedSec = Math.ceil(sec / 60) * 60
  const h = Math.floor(roundedSec / 3600)
  const m = Math.floor((roundedSec % 3600) / 60)
  return `${h}:${String(m).padStart(2, '0')}`
}

export function resolveRaceTargets(
  syncSettings: Record<string, unknown> | null,
): RaceTargets {
  const sec1 = _resolveTargetSec(syncSettings?.['raceTargetSec1'], FALLBACK_RACE_TARGET_SEC1)
  const sec2 = _resolveTargetSec(syncSettings?.['raceTargetSec2'], FALLBACK_RACE_TARGET_SEC2)
  const target = (sec: number, type: unknown, fallback: 'hm' | 'marathon'): RaceTarget => {
    const hm = (type === 'hm' || type === 'marathon' ? type : fallback) === 'hm'
    const label = hm ? 'Halbmarathon' : 'Marathon'
    return { sec, distM: hm ? 21097 : 42195, label, title: `Sub ${_fmtRaceTargetTime(sec)}h ${label}` }
  }
  return {
    event1: target(sec1, syncSettings?.['raceType1'], 'hm'),
    event2: target(sec2, syncSettings?.['raceType2'], 'marathon'),
  }
}

// T-182 Phase B review fix (Bug 1): `handleSave()` in Settings.tsx used to push the entire
// local `s` state as a full replacement for the sync `settings` block — a stale local
// preRaceEnabled could silently overwrite a fresh Desktop `false`. Desktop is the SSoT for
// preRaceEnabled (the checkbox is disabled/read-only in the UI); every OTHER settings key is
// still PWA-user-editable (raceDate1/raceDate2 render as enabled date pickers in Settings.tsx —
// only the preRaceEnabled checkbox is disabled) so those must come from the local edit, not get
// frozen to whatever the Desktop last wrote. Pure so the merge semantics are unit-testable
// without mounting Settings.tsx (this repo has no .tsx component tests — lib-level only).
export function mergeSettingsForPush(
  local: AppSettings,
  baseSettings: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  return {
    ...(baseSettings ?? {}),
    ...local,
    preRaceEnabled: resolvePreRaceEnabled(local.preRaceEnabled, baseSettings ?? null),
  }
}

// T-221: allowlist of keys mergeRemoteSettings is permitted to adopt from the untyped remote
// settings blob — mirrors the AppSettings interface field-for-field. `satisfies
// Record<keyof AppSettings, true>` fails to compile if a future AppSettings field is added here
// without also being added there (or vice versa), so the two can't silently drift. Without this,
// ANY remote key spread onto local AppSettings (e.g. TodayWorkout.tsx used to push a nested
// `event1`/`event2`/duplicate `vdot` before T-221 removed that) — foreign keys landed as extra
// properties on the persisted `coach_settings` object.
const APP_SETTINGS_KEYS = {
  vdot: true, maxHr: true, restHr: true, currentWeeklyKm: true, runsPerWeek: true,
  raceType1: true, raceDate1: true, raceType2: true, raceDate2: true,
  preRaceEnabled: true, experience: true, name: true,
} satisfies Record<keyof AppSettings, true>

// T-182 Phase B review fix (Bug 2): the App.tsx startup merge used to blindly spread
// `data.settings` (untyped JSON from sync.json) over the local AppSettings and cast the
// result — `raceDate1: null` (Event 1 disabled on the Desktop, T-182 Phase A) landed unchanged
// in the non-nullable `AppSettings.raceDate1: string` and got persisted to localStorage, which
// then fed `new Date(null)` = epoch in VdotPaces.tsx. Root-cause fix: strip null/undefined
// values from the remote object before merging — no AppSettings field is nullable by schema, so
// a `null` from the Desktop means "no opinion, keep the local value", never "erase it".
// T-221: additionally restricted to APP_SETTINGS_KEYS — a remote key outside the AppSettings
// shape (e.g. a leftover `event1`/`event2` object, or any other foreign field) is dropped
// instead of silently becoming an extra property on the merged object.
export function mergeRemoteSettings(
  local: AppSettings,
  remote: Record<string, unknown> | null | undefined,
): AppSettings {
  if (!remote) return local
  const cleaned = Object.fromEntries(
    Object.entries(remote).filter(
      ([k, v]) => v !== null && v !== undefined && k in APP_SETTINGS_KEYS
    )
  )
  return { ...local, ...cleaned } as AppSettings
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULTS }
    return { ...DEFAULTS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveSettings(s: AppSettings): boolean {
  return safeSetItem(KEY, JSON.stringify(s))
}

// T-158(b): True when the user has never saved custom settings (coach_settings absent).
// On a fresh install the app renders with DEFAULTS.vdot=47.9 — a personal value that
// suggests false precision. Call sites use this to show a "Standardwert" notice.
// Pure function: reads only localStorage, no side-effects.
export function isUsingDefaultSettings(): boolean {
  return localStorage.getItem(KEY) === null
}

// --- Training Notes ---

// T-339: Verpflegungsprotokoll eines Laufs, Feldnamen wie in sync.json (Grenzen: fuelLog.normalizeFuel).
export interface FuelLog {
  carbs_g: number  // 0–500; 0 = ohne Verpflegung gelaufen
  gut:     number  // 1 starke Beschwerden … 5 keine
  dur_min: number  // 1–600, bewegte Zeit
  date:    string  // lokaler Lauftag YYYY-MM-DD
}

export interface ActivityNote {
  text: string
  rating: number  // 1–5, 0 = keine Sterne
  savedAt: string // ISO timestamp
  fuel?: FuelLog | null  // fehlt = nichts dazu gesagt (Desktop-Bestand gilt), null = gelöscht
}

export function loadNote(activityId: number): ActivityNote | null {
  try {
    const raw = localStorage.getItem(`note_${activityId}`)
    if (!raw) return null
    return JSON.parse(raw) as ActivityNote
  } catch {
    return null
  }
}

// T-170: return value MUST be consumed by callers (RunDetail.tsx) — a `false` means the note
// was NOT persisted; showing a "gespeichert" confirmation regardless would silently lose data.
export function saveNote(activityId: number, text: string, rating: number, fuel?: FuelLog | null): boolean {
  const note: ActivityNote = { text, rating, savedAt: new Date().toISOString() }
  if (fuel !== undefined) note.fuel = fuel
  return safeSetItem(`note_${activityId}`, JSON.stringify(note))
}

export function deleteNote(activityId: number): void {
  localStorage.removeItem(`note_${activityId}`)
}

// --- Week overrides (day swaps) ---

const WEEK_OVERRIDE_PREFIX = 'week_override_'
// Not under WEEK_OVERRIDE_PREFIX on purpose — prefix scans over week_override_* must not see it.
const WEEK_OVERRIDE_PENDING_PREFIX = 'wo_pending_'
const WEEK_DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
export type DaySwap = { originalDay: string; currentDay: string }

// T-335: Anzeige des Speicherstatus folgt Marker- und Push-Änderungen.
const _weekListeners = new Set<() => void>()
export function subscribeWeekState(listener: () => void): () => void {
  _weekListeners.add(listener)
  return () => { _weekListeners.delete(listener) }
}
export function notifyWeekState(): void { _weekListeners.forEach(l => l()) }

// T-260 P-06: a local swap not yet confirmed in the remote sync.json. Value = stamp of the local
// edit, so a push that resolves late cannot clear the marker of a newer edit (clear-if-equal).
export function markWeekOverridePending(weekKey: string, stamp: string = new Date().toISOString()): string {
  safeSetItem(WEEK_OVERRIDE_PENDING_PREFIX + weekKey, stamp)
  notifyWeekState()
  return stamp
}

export function clearWeekOverridePending(weekKey: string, stamp?: string): void {
  try {
    const k = WEEK_OVERRIDE_PENDING_PREFIX + weekKey
    if (stamp === undefined || localStorage.getItem(k) === stamp) localStorage.removeItem(k)
  } catch { /* iOS private mode */ }
  notifyWeekState()
}

export function isWeekOverridePending(weekKey: string): boolean {
  try { return localStorage.getItem(WEEK_OVERRIDE_PENDING_PREFIX + weekKey) !== null } catch { return false }
}

// T-334: Wochen mit laufendem oder wartendem Push. Solange beweist "Remote == lokal" nichts, weil ein
// früherer Push den Stand noch überschreiben kann.
const _heldWeeks = new Map<string, number>()

// Map des jüngsten laufenden Pushs: gilt für die Anzeige auch dann, wenn sie lokal nicht speicherbar war.
const _heldMaps = new Map<string, Record<string, string>>()

export function holdWeekOverridePending(weekKey: string, map?: Record<string, string>): () => void {
  if (map) _heldMaps.set(weekKey, map)
  _heldWeeks.set(weekKey, (_heldWeeks.get(weekKey) ?? 0) + 1)
  return () => {
    const rest = (_heldWeeks.get(weekKey) ?? 1) - 1
    if (rest > 0) _heldWeeks.set(weekKey, rest)
    else { _heldWeeks.delete(weekKey); _heldMaps.delete(weekKey) }
    notifyWeekState()
  }
}

export function isWeekOverrideHeld(weekKey: string): boolean {
  return _heldWeeks.has(weekKey)
}

/** Stempel des offenen Markers, null ohne Marker. */
export function weekOverridePendingStamp(weekKey: string): string | null {
  try { return localStorage.getItem(WEEK_OVERRIDE_PENDING_PREFIX + weekKey) } catch { return null }
}

// null = keine gültige Kopie (fehlt/korrupt). Ein bewusster Reset ist als `[]` gespeichert und gültig.
function localWeekCopy(weekKey: string): DaySwap[] | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(WEEK_OVERRIDE_PREFIX + weekKey) ?? 'null')
    if (!Array.isArray(parsed)) return null
    const valid = parsed.filter(a => a?.originalDay && a?.currentDay)
    return valid.length || !parsed.length ? valid : null
  } catch { return null }
}

function loadWeekSwaps(weekKey: string): DaySwap[] {
  return localWeekCopy(weekKey) ?? []  // korrupt -> aus Remote neu aufbauen
}

// Remote shape: only swapped days (originalDay → currentDay).
export function swapsToMap(arr: DaySwap[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const a of arr) if (a.originalDay !== a.currentDay) map[a.originalDay] = a.currentDay
  return map
}

export function saveWeekMap(weekKey: string, map: Record<string, string>): boolean {
  const swaps: DaySwap[] = Object.entries(map).map(([originalDay, currentDay]) => ({ originalDay, currentDay }))
  return safeSetItem(WEEK_OVERRIDE_PREFIX + weekKey, JSON.stringify(swaps))
}

// T-297 FL1: also used by flushPendingSync to drop weeks the remote already carries.
export function sameMap(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every(k => a[k] === b[k])
}

function localWeekKeys(): string[] {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i) || ''
    if (k.startsWith(WEEK_OVERRIDE_PREFIX)) keys.push(k.slice(WEEK_OVERRIDE_PREFIX.length))
  }
  return keys
}

// Remote-weekOverrides (Desktop) in localStorage spiegeln. Je Woche isoliert (P-11): ein korruptes
// week_override_* oder ein Quota-Fehler darf weder die uebrigen Wochen noch den nachfolgenden
// Notiz-Flush im Startup-Sync abbrechen.
// T-260 P-06: Remote ist SSoT fuer jede Woche, die lokal NICHT pending ist — fehlt die Woche
// (Desktop "Tausche zuruecksetzen") oder ein Tag (Einzel-Undo) remote, wird der lokale Tausch
// verworfen. Pending Wochen bleiben lokal; traegt Remote exakt ihren Stand, endet pending.
export function applyRemoteWeekOverrides(weekOverrides: Record<string, Record<string, string>> | null | undefined): void {
  const remote = weekOverrides ?? {}
  let localKeys: string[] = []
  try { localKeys = localWeekKeys() } catch { /* storage unreadable */ }
  const allWeeks = new Set([...Object.keys(remote), ...localKeys])
  for (const weekKey of allWeeks) {
    try {
      const lsKey = WEEK_OVERRIDE_PREFIX + weekKey
      const raw = remote[weekKey]
      const map: Record<string, string> = raw && typeof raw === 'object' ? raw : {}
      const arr = loadWeekSwaps(weekKey)
      // Ein Marker ohne gültige Kopie ist verwaist: Remote gilt.
      if (isWeekOverridePending(weekKey) && !localWeekCopy(weekKey)) clearWeekOverridePending(weekKey)
      if (isWeekOverridePending(weekKey)) {
        if (!isWeekOverrideHeld(weekKey) && sameMap(swapsToMap(arr), map)) clearWeekOverridePending(weekKey)
        continue
      }
      const updated = WEEK_DAYS
        .filter(d => arr.some(a => a.originalDay === d) || map[d])
        .map(d => ({ originalDay: d, currentDay: map[d] ?? d }))
      if (updated.some(a => a.originalDay !== a.currentDay)) safeSetItem(lsKey, JSON.stringify(updated))
      else if (localStorage.getItem(lsKey) !== null) localStorage.removeItem(lsKey)
    } catch { /* naechste Woche */ }
  }
}

// T-260 P-06: pending weeks as remote-shaped maps (+ stamp) for a re-push on the next sync.
export function pendingWeekOverrideMaps(): Record<string, { stamp: string; map: Record<string, string> }> {
  const out: Record<string, { stamp: string; map: Record<string, string> }> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || ''
      if (!k.startsWith(WEEK_OVERRIDE_PENDING_PREFIX)) continue
      const weekKey = k.slice(WEEK_OVERRIDE_PENDING_PREFIX.length)
      const copy = localWeekCopy(weekKey)  // ohne Kopie nichts zu senden, nie {} als Ersatz
      if (copy) out[weekKey] = { stamp: localStorage.getItem(k) ?? '', map: swapsToMap(copy) }
    }
  } catch { /* storage unreadable */ }
  return out
}

// T-333: gültige Tausche aller Wochen — laufender Push vor ungepushter lokaler Map vor Remote (T-260 P-06).
export function effectiveWeekOverrides(
  remote: Record<string, Record<string, string>> | null | undefined,
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  for (const [wk, map] of Object.entries(remote ?? {})) if (map && typeof map === 'object') out[wk] = map
  for (const [wk, { map }] of Object.entries(pendingWeekOverrideMaps())) out[wk] = map
  for (const [wk, map] of _heldMaps) out[wk] = map
  return out
}
