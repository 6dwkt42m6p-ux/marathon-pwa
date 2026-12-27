// Inhalt: Korrekturen je Aktivität auf diesem Gerät — Speicher, Warteschlange, Zustand für React (T-348).
// Fluss wie bei Notizen: setRunLabel reiht ein -> syncActions.pushRunLabels schreibt `runLabelMutations` ->
//   der Desktop übernimmt in `runLabels` -> adoptRunLabels liest den Stand und leert die Warteschlange.
// Einstieg: useRunLabels (Hook), currentRunLabels, queueRunLabel, adoptRunLabels, isRunLabelPending,
//   pendingRunLabels, mergeRunLabelQueue.
// Regeln: kein Netzwerk; Vorrang und Prüfung nur über strava/labels (Zwilling von coach_labels.py).

import { useSyncExternalStore } from 'react'
import { safeSetItem } from './storage'
import {
  labelMs, labelsFromMutations, mergeLabels, normalizeLabel, type LabelAngaben, type LabelArt, type RunLabelMutation, type RunLabels,
} from './strava/labels'

const STATE_KEY = 'run_labels'                      // zuletzt bekannter gemeinsamer Stand (auch offline)
const QUEUE_KEY = 'pending_run_label_mutations'

const listeners = new Set<() => void>()
let snapshot: { raw: string; labels: RunLabels } | null = null

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function readJson(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}

export function pendingRunLabels(): RunLabelMutation[] {
  const list = readJson(QUEUE_KEY)
  return Array.isArray(list) ? list.filter(m => Number.isInteger(m?.activity_id) && normalizeLabel(m)) : []
}

/** Wirksamer Stand: gemeinsamer Stand plus eigene Warteschlange. Gleiche Daten liefern dasselbe Objekt. */
export function currentRunLabels(): RunLabels {
  let raw = ''
  try { raw = `${localStorage.getItem(STATE_KEY)}|${localStorage.getItem(QUEUE_KEY)}` } catch { /* gesperrter Speicher */ }
  if (snapshot?.raw !== raw) {
    snapshot = { raw, labels: mergeLabels(readJson(STATE_KEY), labelsFromMutations(pendingRunLabels())) }
  }
  return snapshot.labels
}

export function useRunLabels(): RunLabels {
  return useSyncExternalStore(subscribe, currentRunLabels)
}

export function isRunLabelPending(id: number): boolean {
  return pendingRunLabels().some(m => m.activity_id === id)
}

export function useRunLabelPending(id: number): boolean {
  return useSyncExternalStore(subscribe, () => isRunLabelPending(id))
}

/** true, solange der Desktop mindestens eine Korrektur dieses Geräts noch nicht übernommen hat. */
export function useRunLabelsPending(): boolean {
  return useSyncExternalStore(subscribe, () => pendingRunLabels().length > 0)
}

function write(key: string, value: unknown): boolean {
  const ok = safeSetItem(key, JSON.stringify(value))
  listeners.forEach(l => l())
  return ok
}

/**
 * Korrektur (art null = „Automatik verwenden“) einreihen; false, wenn der Gerätespeicher voll ist oder eine Angabe
 * ungültig ist (labels.normalizeLabel). Der Zeitstempel
 * ist immer neuer als der bekannte, sonst gewänne ein Gerät mit vorgehender Uhr dauerhaft.
 */
export function queueRunLabel(id: number, art: LabelArt | null, angaben: LabelAngaben = {}): boolean {
  const alt = labelMs(currentRunLabels()[String(id)]?.ts)
  const ts = new Date(Math.max(Date.now(), alt === null ? 0 : alt + 1)).toISOString()
  const label = normalizeLabel({ ...angaben, art, ts })
  if (!label) return false
  return write(QUEUE_KEY, [...pendingRunLabels().filter(m => m.activity_id !== id),
    { type: 'set', activity_id: id, ...label }])
}

/** Remote-Warteschlange plus eigene Einträge; je Aktivität bleibt der neueste, Fremdes unverändert. */
export function mergeRunLabelQueue(remote: unknown, local: RunLabelMutation[]): RunLabelMutation[] {
  const list: RunLabelMutation[] = Array.isArray(remote) ? remote : []
  const newest = mergeLabels(labelsFromMutations(list), labelsFromMutations(local))
  const mine = local.filter(m => newest[String(m.activity_id)]?.ts === m.ts
    && !list.some(r => r?.activity_id === m.activity_id && r.ts === m.ts))
  const ids = new Set(mine.map(m => m.activity_id))
  return [...list.filter(r => !ids.has(r?.activity_id)), ...mine]
}

/**
 * Geladenen Stand übernehmen und erledigte eigene Einträge entfernen: erledigt ist, was in `runLabels` steht oder
 * dort von etwas Neuerem überholt wurde. Rückgabe: Einträge, die noch in keiner Remote-Warteschlange liegen.
 */
export function adoptRunLabels(sync: { runLabels?: unknown; runLabelMutations?: unknown }): RunLabelMutation[] {
  const applied = mergeLabels(sync.runLabels)
  const remote = labelsFromMutations(sync.runLabelMutations)
  const known = mergeLabels(readJson(STATE_KEY))
  const next = mergeLabels(known, applied, remote)
  const gesichert = JSON.stringify(next) === JSON.stringify(known) || write(STATE_KEY, next)
  const queue = pendingRunLabels()
  const open = queue.filter(m => (labelMs(applied[String(m.activity_id)]?.ts) ?? -1) < (labelMs(m.ts) ?? 0))
  if (gesichert && open.length !== queue.length) write(QUEUE_KEY, open)   // sonst ginge die Korrektur hier verloren
  return open.filter(m => (labelMs(remote[String(m.activity_id)]?.ts) ?? -1) < (labelMs(m.ts) ?? 0))
}
