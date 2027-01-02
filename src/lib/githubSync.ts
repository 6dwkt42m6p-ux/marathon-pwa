// Inhalt: Geraete-Sync ueber data/sync.json im GitHub-Repo (Desktop <-> PWA).
// Zweck: sync.json lesen (TTL-Cache, UTF-8-sicher, T-208) und schreiben (pushSync);
//   Typen des Desktop-Plans (T-024: PWA rendert verbatim, rechnet nie neu).
// Einstieg: fetchSync, fetchSyncFresh + onAppResume (T-335), refreshIfOutdated, pushSync, SyncData, SyncedPlan/SyncedPlanWeek/SyncedPlanSession,
//   getToken/setToken/clearToken/hasToken (GitHub-PAT).
//   letzterStand/ladeSyncKopie: nur für die Anzeige (Sitzung bzw. Gerätekopie), nie für Schreibwege.
// Regeln: importiert ./storage (safeSetItem), ./syncKopie und Typen aus ./plan; Write-back-Queues
//   (Injury/Notes/weekOverrides) sind PWA->Desktop, Desktop bleibt SSoT.

import { safeSetItem } from './storage'
import { liesKopie, loescheKopie, meldeAlt, meldeFrisch, meldeLaden, sichereKopie, type Kopie } from './syncKopie'
import type { WorkoutStrukturDaten } from './plan'

// D-061 / T-264: sync.json liegt im PRIVATEN Daten-Repo (Gesundheits-/Strava-Daten) — nie im
// öffentlichen PWA-Repo. Lesen nur über die Contents-API mit Token (raw.githubusercontent geht
// bei privaten Repos ohne Auth nicht). Einzige Stelle für das Ziel.
const OWNER = '6dwkt42m6p-ux'
const REPO   = 'marathon-data'
const PATH   = 'data/sync.json'
const API    = 'https://api.github.com'
export const SYNC_REPO = `${OWNER}/${REPO}`
const REPO_URL = `${API}/repos/${OWNER}/${REPO}`
export const SYNC_CONTENTS_URL = `${REPO_URL}/contents/${PATH}`

// Token abgelaufen/ungültig (401) oder ohne Sicht aufs private Sync-Repo (403, unsichtbar 404).
export class SyncAccessError extends Error {
  readonly status: number
  constructor(status: number) {
    super(status === 401
      ? 'GitHub 401: Token ungültig oder abgelaufen — in den Einstellungen einen neuen Token speichern.'
      : `GitHub ${status}: Token hat keinen Zugriff auf ${SYNC_REPO} — Token-Scope erweitern ` +
        `(Fine-grained Token: Repository access inkl. ${REPO}, Permission Contents: Read and write).`)
    this.name = 'SyncAccessError'
    this.status = status
    Object.setPrototypeOf(this, new.target.prototype)
  }
}

// T-024: Plan serialized by Streamlit — PWA renders verbatim, never recomputes
// T-323/T-328: maschinenlesbare Rollen-Vorgabe (nur Rolleneinheiten); hf/watt je nach FTP-Stand.
export interface SyncedRolle {
  art:       'lang' | 'kurz' | 'sweetspot' | string
  dauer_min: [number, number] | number[]
  hf:        number[] | null
  watt:      number[] | null
  ftp_test:  boolean
}

// T-338: Verpflegungsvorgabe (coach_fuel.py); die PWA rechnet nichts und zeigt nur `text`.
export interface SyncedVerpflegung {
  rate_gh: number
  gel_g:   number
  gels:    { min: number; km: number }[]
  total_g: number
  text:    string
}

export interface SyncedPlanSession {
  tag:      string   // "Mo", "Di", etc. — post-weekOverrides day (Desktop-applied)
  typ:      string   // "Regeneration", "Qualität ⭐", etc.
  km:       number | null  // null for cross-training / rest
  vorgabe:  string
  struktur: string
  dauer:    string
  hinweis:  string
  original_tag?: string  // T-217: tag before weekOverrides were applied; absent in sync.json
                          // snapshots written before this field existed (backward-compat) —
                          // consumers must fall back to `tag` (session.original_tag ?? session.tag)
  // T-246 (Desktop) additiv gesetzt; T-247-Reviewer-Hinweis: ohne dieses Feld ist der Wert
  // am realen Sync-Konsumenten typseitig unsichtbar, obwohl coach.py ihn schon serialisiert.
  struktur_daten?: WorkoutStrukturDaten | null
  // T-323/T-328: nur Rolleneinheiten (typ "Aerob", km null); fehlt bei Laufeinheiten/alten Payloads.
  rolle?: SyncedRolle | null
  // T-338: nur Läufe ab 90 min; fehlt sonst und bei alten Payloads.
  verpflegung?: SyncedVerpflegung | null
}

export interface SyncedPlanWeek {
  week_nr:    number
  week_start: string   // ISO date "YYYY-MM-DD"
  phase:      string
  planned_km: number
  is_current: boolean
  sessions:   SyncedPlanSession[]
  roll_off?:  boolean  // T-356: Woche ohne Rollentrainer, Radeinheiten entfallen
  error?:     string   // T-157: set by Desktop when session build fails ("sessions_failed")
}

export interface SyncedPlanPaces {
  E_low:  string   // "m:ss"
  E_high: string
  M:      string
  T:      string
  I:      string
  R:      string
}

export interface SyncedPlan {
  schemaVersion: number
  generatedAt:   string   // ISO datetime UTC
  generatedBy:   'streamlit'
  vdot:          number
  paces:         SyncedPlanPaces
  inputHash:     string
  weeks:         SyncedPlanWeek[]
  fuel?:         { gel_g: number } | null  // T-338: Gelgröße aus den Desktop-Einstellungen
  ftp?:          number | null   // T-125: FTP from Desktop coach_profile; null when not set
  threshold?:    import('./strava').SyncedThreshold | null   // T-138: threshold for rTSS/hrTSS
  injury_breaks?: import('./injury').RawInjuryBreak[]        // T-132: read-only, Desktop SSoT
  notes?:        Record<string, import('./notesSync').SyncedNote>  // T-156: Desktop→PWA, read-only
  // T-349: rechnet der Desktop ab T-345; ungeprüft, nur über parsePerformance/parseLoad (leistung.ts) lesen.
  performance?:  unknown
  load?:         unknown
}

export interface SyncData {
  settings?:              Record<string, unknown>
  weekOverrides?:         Record<string, Record<string, string>>
  plan?:                  SyncedPlan    // T-024: set by Streamlit, read by PWA
  planRecomputeRequested?: boolean      // T-024: set by PWA when inputs change
  injuryBreakMutations?:  import('./injury').InjuryBreakMutation[]  // T-132: PWA→Desktop queue
  noteMutations?:         import('./notesSync').NoteMutation[]       // T-156: PWA→Desktop queue
  // T-348: Korrekturen je Aktivität; Stand (Desktop) und PWA→Desktop-Warteschlange.
  runLabels?:             import('./strava/labels').RunLabels
  runLabelMutations?:     import('./strava/labels').RunLabelMutation[]
  // T-351: Stand der Einstellungen (Mac) und App→Mac-Warteschlange; `profile` ungeprüft, nur über appSettings lesen.
  profile?:               unknown
  settingsMutations?:     import('./appSettings').SettingsMutation[]
  lastModified?:          string
  lastDevice?:            'pwa' | 'streamlit'
  // T-184: Desktop-resolved per-activity weather (id-as-string → °C), same rolling 52-week
  // window as the activity cache. Read-only for the PWA — never re-derive weather here
  // (D-031 coordinate-rounding privacy guarantee stays in exactly one place: Desktop).
  activityTemps?:         Record<string, number>
  // T-270: Desktop-HF-Histogramme (Sekunden je bpm) der letzten 12 Wochen, read-only.
  intensityHist?:         Record<string, { hist: Record<string, number>; durMin: number }>
  // T-196/D-047: Desktop-resolved test-run results (id-as-string → result), Weg B. Read-only
  // for the PWA — presence of the key IS the test-run marker (no separate isTestRun flag).
  // `text` is display-ready (rendered by coach.test_run_badge_text on the Desktop) — the PWA
  // renders it verbatim and formats nothing itself (D-040: a test run has no target pace, so
  // an execution verdict there is meaningless — exactly one formatter, no twin).
  testRuns?:              Record<string, {
    vdot: number; reliable: boolean; text: string
    date?: string; applied?: boolean; appliedVdot?: number | null   // T-344: Anker fuer vdotAt
    korrektur?: Record<string, string | null>   // T-348: gilt nur mit diesen Korrekturen (labels.withoutLabelledTests)
  }>
}

const TOKEN_KEY = 'github_sync_token'

export function getToken()          { return localStorage.getItem(TOKEN_KEY) ?? '' }
// T-170: boolean return — useGeraeteSync surfaces a warning when the token could not be
// persisted (quota); minimum bucket per ticket, the App-level STORAGE_WARNING_KEY banner
// (T-163) fires automatically via safeSetItem regardless of whether the caller checks this.
export function setToken(t: string): boolean { return safeSetItem(TOKEN_KEY, t) }
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
  _fetchCache = null
  _letzter = null
  void loescheKopie()
}
export function hasToken()          { return !!localStorage.getItem(TOKEN_KEY) }

function headers() {
  return {
    'Authorization': `Bearer ${getToken()}`,
    'Accept': 'application/vnd.github.v3+json',
    'Content-Type': 'application/json',
  }
}

// T-334: ein hängender Request würde sonst die Schreib-Warteschlange (syncActions) dauerhaft blockieren.
const REQUEST_TIMEOUT_MS = 15_000
async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const req = { ...init, headers: headers() }
  if (typeof AbortSignal.timeout === 'function') {
    return fetch(url, { ...req, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  }
  // T-335: iOS < 16. Der Timer deckt auch das Lesen des Bodys ab und endet erst danach.
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), REQUEST_TIMEOUT_MS)
  const done = () => clearTimeout(timer)
  let res: Response
  try {
    res = await fetch(url, { ...req, signal: ctl.signal })
  } catch (e) {
    done()
    throw e
  }
  if (!res.ok) done()  // Fehlerantworten werden nicht gelesen
  else {
    const json = res.json.bind(res)
    res.json = () => json().finally(done)
  }
  return res
}

// Module-level cache for fetchSync — deduplicates parallel calls and avoids
// redundant GitHub API requests on tab switches within the TTL window.
const FETCH_TTL_MS = 60_000  // 60 s
let _fetchCache: { result: { data: SyncData; sha: string } | null; ts: number } | null = null
let _letzter: SyncData | null = null  // in dieser Sitzung geladen oder geschrieben
let _fetchInFlight: Promise<{ data: SyncData; sha: string } | null> | null = null

// T-334: zählt (möglicherweise) angekommene Schreibzugriffe; davor gestartete Leseantworten verfallen.
let _writeGen = 0
const _readGen = new WeakMap<SyncData, number>()  // Stand der Generation, zu dem ein Objekt gelesen wurde
// T-335: je Anfrage merken, ob seit ihrem Start das Netz zurückkam. Dieser Listener ist beim Modul-Load
// registriert und läuft daher vor denen aus onAppResume.
let _onlineCount = 0
const _startedAt = new WeakMap<Promise<unknown>, number>()
if (typeof window !== 'undefined') window.addEventListener('online', () => { _onlineCount++ })

function _invalidateReads(): void {
  _writeGen++
  _fetchCache = null
}

// T-208: base64 → UTF-8. atob() allein liefert eine Latin-1-Bytefolge — aus "Qualität ⭐"
// wird "QualitÃ¤t â­". Das blieb monatelang unsichtbar, weil Streamlit mit
// json.dumps(ensure_ascii=True) schreibt (reines ASCII, \u-Escapes) und atob() darauf
// verlustfrei ist; sobald aber die PWA zuletzt geschrieben hatte (pushSync kodiert UTF-8),
// stand roher UTF-8 in der Datei und der ganze Wochenplan war am iPhone zerschossen.
// Diese Funktion ist die exakte Umkehrung der Kodierung in pushSync — beide Richtungen
// müssen UTF-8 sprechen, sonst ist der Roundtrip wieder asymmetrisch.
function b64ToUtf8(b64: string): string {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder('utf-8').decode(bytes)
}

async function _repoAccessible(): Promise<boolean> {
  const res = await request(REPO_URL, { cache: 'no-store' })
  if (res.status === 403 || res.status === 404) return false
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  return true
}

async function _doFetchSync(): Promise<{ data: SyncData; sha: string } | null> {
  // no-store: GitHub sendet max-age=60, auch der 409-Retry bekäme sonst eine alte sha.
  const res = await request(SYNC_CONTENTS_URL, { cache: 'no-store' })
  if (res.status === 401 || res.status === 403) throw new SyncAccessError(res.status)
  if (res.status === 404) {
    // Privates Repo: 404 heißt auch „kein Zugriff". Nur wenn das Repo lesbar ist, fehlt bloß die Datei.
    if (!(await _repoAccessible())) throw new SyncAccessError(404)
    return null
  }
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  const j = await res.json()
  const data: SyncData = JSON.parse(b64ToUtf8(j.content.replace(/\n/g, '')))
  return { data, sha: j.sha }
}

export async function fetchSync(force = false): Promise<{ data: SyncData; sha: string } | null> {
  if (!hasToken()) return null

  // Bypass cache for explicit refresh actions (e.g. Settings sync button)
  if (!force) {
    if (_fetchCache && Date.now() - _fetchCache.ts < FETCH_TTL_MS) {
      return _fetchCache.result
    }
    // Share in-flight promise so concurrent callers get the same request
    if (_fetchInFlight) return _fetchInFlight
  }

  const p = _fetchCurrent().finally(() => {
    if (_fetchInFlight === p) _fetchInFlight = null  // eine neuere force-Anfrage nicht abhängen
  })
  _fetchInFlight = p
  _startedAt.set(p, _onlineCount)
  return p
}

// T-335: für die Rückkehr in die App — Cache umgehen, aber kurz aufeinander folgende Ereignisse
// (visibilitychange + online, mehrere Konsumenten) teilen sich eine Anfrage.
const RESUME_DEDUPE_MS = 5_000
export function fetchSyncFresh(): Promise<{ data: SyncData; sha: string } | null> {
  const shared = _fetchInFlight
  if (shared) {  // nicht über fetchSync: das läse erst den 60-s-Cache
    if (_startedAt.get(shared) === _onlineCount) return shared
    // Vor dem letzten `online` gestartet: scheitert sie, einmal neu; weitere Wartende teilen das.
    return shared.catch(() => _fetchInFlight ?? fetchSync(true))
  }
  const age = _fetchCache ? Date.now() - _fetchCache.ts : -1
  return fetchSync(age < 0 || age >= RESUME_DEDUPE_MS)
}

/** Ruft `resume` bei Rückkehr in die App und bei wiederhergestelltem Netz; liefert das Abmelden. */
export function onAppResume(resume: () => void): () => void {
  const onVisibility = () => { if (document.visibilityState === 'visible') resume() }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('online', resume)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', resume)
  }
}

// Wurde während der Anfrage geschrieben, ist die Antwort überholt: Push-Cache nehmen oder neu lesen.
async function _fetchCurrent(): Promise<{ data: SyncData; sha: string } | null> {
  meldeLaden()
  for (;;) {
    const gen = _writeGen
    let result: Awaited<ReturnType<typeof _doFetchSync>>
    try { result = await _doFetchSync() } catch (e) { meldeAlt(e); throw e }
    if (!hasToken()) return null  // Zugang während der Anfrage entfernt: nichts mehr behalten
    if (gen === _writeGen) {
      if (result) { _readGen.set(result.data, gen); _merkeStand(result.data) }
      else meldeAlt(null)
      _fetchCache = { result, ts: Date.now() }
      return result
    }
    if (_fetchCache) return _fetchCache.result
  }
}

function _merkeStand(data: SyncData): void {
  _letzter = data
  meldeFrisch()
  void sichereKopie(data)
}

/** Zuletzt in dieser Sitzung geladener Stand, ohne Anfrage. Nur Anzeige. */
export const letzterStand = (): SyncData | null => hasToken() ? _letzter : null

/** Stand früherer Sitzungen für die Anzeige beim Start; wirft nie. */
export async function ladeSyncKopie(): Promise<Kopie | null> {
  if (!hasToken()) { void loescheKopie(); return null }
  const kopie = await liesKopie()
  return hasToken() ? kopie : null
}

// Wurde seit dem Lesen von `data` geschrieben, den aktuellen Stand liefern, sonst `data` selbst.
export async function refreshIfOutdated(data: SyncData, sha: string): Promise<{ data: SyncData; sha: string } | null> {
  const gen = _readGen.get(data)
  return gen === undefined || gen === _writeGen ? { data, sha } : fetchSync()
}

// T-151: rebuildFn closes the 409-retry RMW race — called with the freshly fetched
// remote state so the caller's mutation is re-applied against the latest data instead
// of the stale snapshot from the initial fetch.  Without rebuildFn, the original data
// is reused (backward-compatible for callers that do not perform a Read-Modify-Write).
export async function pushSync(
  data: SyncData,
  sha?: string,
  rebuildFn?: (fresh: SyncData) => SyncData,
  _retried = false,
): Promise<void> {
  if (!hasToken()) return
  const payload: SyncData = { ...data, lastModified: new Date().toISOString(), lastDevice: 'pwa' }
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(payload, null, 2))))
  const body: Record<string, unknown> = {
    message: `sync: PWA update ${new Date().toLocaleString('de-DE')}`,
    content,
  }
  if (sha) body.sha = sha
  let res: Response
  try {
    res = await request(SYNC_CONTENTS_URL, { method: 'PUT', body: JSON.stringify(body) })
  } catch (e) {
    _invalidateReads()  // Abbruch/Netzfehler: der Server kann trotzdem geschrieben haben
    throw e
  }
  if (res.status >= 500) _invalidateReads()
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new SyncAccessError(res.status)
  if (res.status === 409 && !_retried) {
    // Stale sha due to concurrent Streamlit write — fetch fresh sha and retry once.
    // force=true bypasses the 60s TTL cache: the cache sha is exactly what caused the
    // 409, so returning it again would loop forever.  If the refresh-fetch fails or
    // returns null (no token / 404), throw a clear error rather than silently
    // overwriting with sha=undefined (last-write-wins).
    const fresh = await fetchSync(true)
    if (!fresh) {
      throw new Error('Konflikt beim Speichern — frischer Stand nicht abrufbar. Bitte erneut versuchen.')
    }
    // rebuildFn: re-apply the caller's own mutation against the freshly fetched remote
    // state, preserving concurrent writes (e.g. Desktop plan-push or Desktop queue-pop)
    // that arrived between our initial fetch and this push.
    const retryData = rebuildFn ? rebuildFn(fresh.data) : data
    return pushSync(retryData, fresh.sha, rebuildFn, true)
  }
  if (!res.ok) throw new Error(`GitHub push ${res.status}`)
  _invalidateReads()  // vor dem Body-Lesen, damit dazwischen keine alte Antwort in den Cache kommt
  // T-260 Fix-Loop 1: the 60-s fetchSync cache still holds the pre-push state — a remount within
  // the TTL would treat it as remote SSoT (weekOverrides) and drop just-pushed changes. Seed the
  // cache with what we wrote (+ new sha from the PUT response); without a sha just invalidate.
  let newSha: string | undefined
  try {
    const j = await res.json()
    if (typeof j?.content?.sha === 'string') newSha = j.content.sha
  } catch { /* no/invalid body */ }
  if (newSha) _readGen.set(payload, _writeGen)
  if (hasToken()) _merkeStand(payload)
  _fetchCache = newSha ? { result: { data: payload, sha: newSha }, ts: Date.now() } : null
}
