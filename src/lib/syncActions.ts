// Inhalt: Schreibende sync.json-Aktionen der PWA (T-282) — einzige Stelle für pushSync-Aufrufe.
// Muster (T-297): jede Aktion ist nur ihr Builder; fetchAndPush übernimmt Token-Policy,
//   fetchSync(force) bzw. übergebene data/sha, pushSync mit Builder als 409-Rebuild (T-151).
//   Pending-Marker setzen/löschen erst nach Erfolg (Rückgabe true).
// Einstieg: pushNoteMutations (RunDetail), saveRunLabel (Korrektur einer Einheit, T-348),
//   saveAppSettings (Einstellungen der neuen Ansicht, T-351), pushInjuryMutation (Settings), saveWeekSwap +
//   weekSaveStatus (TodayWorkout, über pushWeekOverride), pushSettings (Settings),
//   pushPlanRecomputeRequest + buildSettingsPushPayload (TodayWorkout); undoWeekSwap (neue Ansicht); flushPendingSync
//   (App-Start/-Rückkehr + Settings-Sync, Notizen + Wochen-Tausche + Korrekturen in EINEM Push, D-070).
// Reihenfolge (T-334): alle Schreibaktionen laufen nacheinander durch `enqueue`; innerhalb eines Jobs
//   nur doFetchAndPush aufrufen (fetchAndPush/enqueue dort würde sich selbst blockieren).
// Token-Policy (T-297): ohne Token kein Netz, kein Marker/Overlay; push* liefern dann false.
// Fehler: push*/pushPlan* reichen jeden Fehler (inkl. SyncAccessError) an den Aufrufer durch —
//   der entscheidet still vs. UI-Meldung. flushPendingSync ist best-effort und rejectet nie.
// Regeln: lib-only (keine Komponenten); Desktop bleibt SSoT, Queues sind PWA→Desktop.

import { fetchSync, pushSync, hasToken, refreshIfOutdated, SyncAccessError, type SyncData } from './githubSync'
import {
  appendPendingNoteMutation, loadPendingNoteMutations, mergeNoteMutationQueue,
  markNoteMutationsPushed, reconcilePendingNoteMutations, type NoteMutation,
} from './notesSync'
import { adoptRunLabels, mergeRunLabelQueue, pendingRunLabels, queueRunLabel } from './runLabels'
import { adoptSettings, markSettingsSent, mergeSettingsQueue, pendingSettings, queueSettings, type Werte } from './appSettings'
import type { LabelAngaben, LabelArt, RunLabelMutation } from './strava/labels'
import { savePendingMutation, type InjuryBreakMutation } from './injury'
import {
  mergeSettingsForPush, pendingWeekOverrideMaps, clearWeekOverridePending, sameMap,
  holdWeekOverridePending, isWeekOverrideHeld, saveWeekMap, markWeekOverridePending,
  isWeekOverridePending, weekOverridePendingStamp, notifyWeekState, type AppSettings,
} from './storage'

type Builder = (base: SyncData) => SyncData

interface PushOpts {
  /** Bereits geladener Remote-Stand → kein eigener Fetch (App-Start/Settings-Sync). */
  base?: { data: SyncData; sha: string }
  /** true: ohne Remote-Datei (fresh === null) nicht pushen (T-024 Recompute-Flag). */
  requireRemote?: boolean
}

interface PushOutcome { sent: boolean; hadRemote: boolean }

let _queue: Promise<unknown> = Promise.resolve()

// Aufrufreihenfolge = Schreibreihenfolge; ein fehlgeschlagener Job hält die folgenden nicht auf.
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const p = _queue.then(job)
  _queue = p.catch(() => undefined)
  return p
}

function fetchAndPush(build: Builder, opts: PushOpts = {}): Promise<PushOutcome> {
  return enqueue(() => doFetchAndPush(build, opts))
}

// T-297: the single fetch → build → push path; token policy lives only here (githubSync's own
// check stays as internal safety net, non-goal). `hadRemote` = pushed onto a fetched file.
async function doFetchAndPush(build: Builder, opts: PushOpts): Promise<PushOutcome> {
  const skipped = { sent: false, hadRemote: false }
  if (!hasToken()) return skipped
  const remote = opts.base ?? await fetchSync(true)
  if (!remote && opts.requireRemote) return skipped
  // FL1: token may be cleared during the fetch — pushSync would then return silently and the
  // caller would set markers for a push that never happened. pushSync checks synchronously too.
  if (!hasToken()) return skipped
  await pushSync(build(remote?.data ?? {}), remote?.sha, build)
  return { sent: true, hadRemote: !!remote }
}

// T-156/T-170/T-260 P-04: queue first (synchronous, before any await) — also without token, so the
// next flush carries it; a failed queue write must not drop the mutation from this push.
// Marked pushed only when a remote state was fetched.
export async function pushNoteMutations(mutation: NoteMutation): Promise<boolean> {
  const queued = appendPendingNoteMutation(mutation)
  // Read once after the fetch (first build) and reused by the 409 rebuild — as before T-297.
  const sent: { list?: NoteMutation[] } = {}
  const r = await fetchAndPush(base => {
    sent.list ??= queued ? loadPendingNoteMutations() : [...loadPendingNoteMutations(), mutation]
    return { ...base, noteMutations: mergeNoteMutationQueue(base.noteMutations, sent.list) }
  })
  if (r.hadRemote && sent.list) markNoteMutationsPushed(sent.list.map(m => m.ts))
  return r.sent
}

export interface RunLabelSave { stored: boolean; sent: boolean }

// T-348: Korrektur (art null = Automatik) sofort lokal, dann senden. Wirft nie: Nicht Gesendetes bleibt in der
// Warteschlange und geht beim nächsten Flush mit; stored=false heißt Gerätespeicher voll, dann gilt nichts.
export async function saveRunLabel(id: number, art: LabelArt | null, angaben: LabelAngaben = {}): Promise<RunLabelSave> {
  if (!queueRunLabel(id, art, angaben)) return { stored: false, sent: false }
  try {
    const r = await fetchAndPush(base => ({
      ...base, runLabelMutations: mergeRunLabelQueue(base.runLabelMutations, pendingRunLabels()),
    }))
    return { stored: true, sent: r.sent }
  } catch {
    return { stored: true, sent: false }
  }
}

// T-351: Einstellungen einreihen, dann senden; Regeln wie saveRunLabel. Geprüft und übernommen wird am Mac.
export async function saveAppSettings(changes: Werte): Promise<RunLabelSave> {
  if (!queueSettings(changes)) return { stored: false, sent: false }
  let ids: string[] = []
  try {
    const r = await fetchAndPush(base => {
      const offen = pendingSettings()
      ids = offen.map(m => m.id)
      return { ...base, settingsMutations: mergeSettingsQueue(base.settingsMutations, offen, base.profile) }
    })
    if (r.sent) markSettingsSent(ids)
    return { stored: true, sent: r.sent }
  } catch {
    return { stored: true, sent: false }
  }
}

// T-132/T-152: optimistic overlay marker only after a successful push.
export async function pushInjuryMutation(mutation: InjuryBreakMutation): Promise<boolean> {
  const r = await fetchAndPush(base => ({
    ...base,
    injuryBreakMutations: [...(base.injuryBreakMutations ?? []), mutation],
  }))
  if (r.sent) savePendingMutation(mutation)
  return r.sent
}

// T-217/T-260 P-06: marker set by the caller at edit time; cleared here on success via stamp
// (clear-if-equal), so a late push cannot clear the marker of a newer edit.
export function pushWeekOverride(weekKey: string, map: Record<string, string>, stamp: string): Promise<boolean> {
  const release = holdWeekOverridePending(weekKey, map)  // synchron: gilt schon während des Wartens
  return enqueue(async () => {
    try {
      const r = await doFetchAndPush(base => ({
        ...base,
        weekOverrides: { ...(base.weekOverrides ?? {}), [weekKey]: map },
      }), {})
      if (r.sent) clearWeekOverridePending(weekKey, stamp)
      return r.sent
    } finally { release() }
  })
}

// T-335: Ausgang des jüngsten Tauschs je Woche; jeder Stand ist ein neues Objekt (Snapshot für React).
export interface WeekSave {
  state:  'saving' | 'saved' | 'failed' | 'noToken'
  map:    Record<string, string>
  /** false: lokal nicht speicherbar (Speicher voll) — es wird nichts automatisch nachgeholt. */
  stored: boolean
  error:  string | null
  /** true: GitHub lehnt den Zugriff ab (401/403/404) — ohne Eingriff wird nichts nachgeholt. */
  access: boolean
}

const _weekSaves = new Map<string, WeekSave>()

export function weekSaveStatus(weekKey: string): WeekSave | undefined { return _weekSaves.get(weekKey) }
/** Nur für Tests. */
export function resetWeekSaveStatus(): void { _weekSaves.clear() }

// Lokal nicht speicherbar: kein neuer Marker. Ein älterer samt gültiger Kopie bleibt; gelingt der Push
// trotzdem, beendet ihn dessen Stempel, damit der Flush den alten Stand nicht darüberschreibt.
export async function saveWeekSwap(weekKey: string, map: Record<string, string>): Promise<void> {
  let stored = saveWeekMap(weekKey, map)
  if (stored) {
    markWeekOverridePending(weekKey)
    stored = isWeekOverridePending(weekKey)
  } else if (!pendingWeekOverrideMaps()[weekKey]) clearWeekOverridePending(weekKey)
  const stamp = weekOverridePendingStamp(weekKey) ?? ''  // neuer Marker, sonst der für den früheren Stand

  const current: WeekSave = { state: 'saving', map, stored, error: null, access: false }
  _weekSaves.set(weekKey, current)
  notifyWeekState()
  const finish = (state: WeekSave['state'], accessError: string | null = null) => {
    if (_weekSaves.get(weekKey) !== current) return  // ein neuerer Tausch bestimmt die Anzeige
    const error = state === 'saved' ? null
      : [stored ? null : 'Gerätespeicher voll', accessError].filter(Boolean).join(' · ') || null
    _weekSaves.set(weekKey, { ...current, state, error, access: accessError !== null })
    notifyWeekState()
  }
  try {
    // false liefert der Push nur ohne Token (Token-Policy T-297).
    finish(await pushWeekOverride(weekKey, map, stamp) ? 'saved' : 'noToken')
  } catch (e) {
    finish('failed', e instanceof SyncAccessError ? e.message : null)
  }
}

export type UndoErgebnis = 'ok' | 'ueberholt' | 'ungeprueft'

class Ueberholt extends Error {}

/**
 * T-347: Rückgängig nur, wenn die Woche noch `eigen` trägt (auch beim 409-Rebuild geprüft). Solange der eigene
 * Tausch ungepusht ist, darf der Server noch `davor` haben. 'ueberholt'/'ungeprueft' schreiben nichts.
 */
export async function undoWeekSwap(
  weekKey: string, eigen: Record<string, string>, davor: Record<string, string>,
): Promise<UndoErgebnis> {
  const ergebnis = await enqueue(async (): Promise<UndoErgebnis | 'lokal'> => {
    const offen = isWeekOverridePending(weekKey)
    try {
      const r = await doFetchAndPush(base => {
        const dort = base.weekOverrides?.[weekKey] ?? {}
        if (!sameMap(dort, eigen) && !(offen && sameMap(dort, davor))) throw new Ueberholt()
        return { ...base, weekOverrides: { ...(base.weekOverrides ?? {}), [weekKey]: davor } }
      }, {})
      if (!r.sent) return 'lokal'  // ohne Token gibt es nur den lokalen Stand
    } catch (e) {
      if (e instanceof Ueberholt) return 'ueberholt'
      return offen ? 'lokal' : 'ungeprueft'
    }
    const stored = saveWeekMap(weekKey, davor)
    clearWeekOverridePending(weekKey)
    _weekSaves.set(weekKey, { state: 'saved', map: davor, stored, error: null, access: false })
    notifyWeekState()
    return 'ok'
  })
  if (ergebnis !== 'lokal') return ergebnis
  void saveWeekSwap(weekKey, davor)
  return 'ok'
}

// T-182 Phase B: settings are merged (mergeSettingsForPush), never replaced.
export async function pushSettings(local: AppSettings): Promise<boolean> {
  const r = await fetchAndPush(base => ({ ...base, settings: mergeSettingsForPush(local, base.settings) }))
  return r.sent
}

// T-221: only the flag (Desktop reads nothing else here) — settings are pushed by pushSettings.
// Immediate payload builder AND 409-rebuildFn.
export function buildSettingsPushPayload(base: SyncData): SyncData {
  return { ...base, planRecomputeRequested: true }
}

// T-024: unlike the other paths, no push when no remote state exists (fresh === null).
export async function pushPlanRecomputeRequest(): Promise<boolean> {
  const r = await fetchAndPush(buildSettingsPushPayload, { requireRemote: true })
  return r.sent
}

// T-156/T-260 P-04/P-06, T-297/D-070: re-push pending note mutations AND pending week swaps against
// already-fetched data in ONE push (two parallel PUTs on the same sha → guaranteed 409).
// Only real work is pushed (FL1): mutations missing from data.noteMutations (the rest stays pending
// until applied) and weeks whose remote map differs (equal ones are cleared without a push — the
// Settings path has no applyRemoteWeekOverrides beforehand). Each part is read in its own try so
// corrupt input of one does not block the other; whole body in try — callers `void`, never rejects.
export function flushPendingSync(data: SyncData, sha: string): Promise<void> {
  return enqueue(() => doFlush(data, sha))
}

async function doFlush(data: SyncData, sha: string): Promise<void> {
  try {
    // Überholten Stand ersetzen, sonst gilt Altes als bestätigt.
    const latest = await refreshIfOutdated(data, sha)
    if (!latest) return
    ;({ data, sha } = latest)
    let notes: NoteMutation[] = []
    try {
      const remaining = reconcilePendingNoteMutations({ noteMutations: data.noteMutations, notes: data.plan?.notes })
      const remoteTs = new Set((data.noteMutations ?? []).map(m => m.ts))
      notes = remaining.filter(m => !remoteTs.has(m.ts))
    } catch { /* corrupt queue/remote — notes stay pending */ }
    let labels: RunLabelMutation[] = []
    try { labels = adoptRunLabels(data) } catch { /* unlesbar — bleibt ausstehend */ }
    let einst: ReturnType<typeof adoptSettings> = []
    try { einst = adoptSettings(data) } catch { /* unlesbar — bleibt ausstehend */ }
    let weeks: ReturnType<typeof pendingWeekOverrideMaps> = {}
    try { weeks = pendingWeekOverrideMaps() } catch { /* storage unreadable */ }
    const weekKeys: string[] = []
    for (const w of Object.keys(weeks)) {
      if (isWeekOverrideHeld(w)) continue  // eigener Push wartet noch hinter diesem Flush
      const raw = data.weekOverrides?.[w]
      if (sameMap(weeks[w].map, raw && typeof raw === 'object' ? raw : {})) clearWeekOverridePending(w, weeks[w].stamp)
      else weekKeys.push(w)
    }
    if (notes.length === 0 && weekKeys.length === 0 && labels.length === 0 && einst.length === 0) return
    const build: Builder = base => {
      const out: SyncData = { ...base }
      if (notes.length) out.noteMutations = mergeNoteMutationQueue(base.noteMutations, notes)
      if (labels.length) out.runLabelMutations = mergeRunLabelQueue(base.runLabelMutations, labels)
      if (einst.length) out.settingsMutations = mergeSettingsQueue(base.settingsMutations, einst, base.profile)
      if (weekKeys.length) {
        const wo = { ...(base.weekOverrides ?? {}) }
        for (const w of weekKeys) wo[w] = weeks[w].map
        out.weekOverrides = wo
      }
      return out
    }
    const r = await doFetchAndPush(build, { base: { data, sha } })
    if (!r.sent) return
    if (notes.length) markNoteMutationsPushed(notes.map(m => m.ts))
    if (einst.length) markSettingsSent(einst.map(m => m.id))
    for (const w of weekKeys) clearWeekOverridePending(w, weeks[w].stamp)
  } catch { /* best-effort — stays pending */ }
}
