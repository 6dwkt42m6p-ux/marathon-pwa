// Inhalt: Einstellungen aus der App (T-351) — Warteschlange, zuletzt bekannter Stand vom Mac, Zustand für React.
// Fluss: queueSettings reiht {id, ts, changes} ein -> syncActions.saveAppSettings schreibt `settingsMutations` ->
//   der Mac prüft und übernimmt -> `profile` trägt Werte, Bereiche und Ergebnisse zurück -> adoptSettings.
// Einstieg: useAppSettings (Hook), currentAppSettings, statusOf, queueSettings, pendingSettings, mergeSettingsQueue,
//   markSettingsSent, adoptSettings.
// Regeln: kein Netzwerk; geprüft wird am Mac (settings_sync.py), dort steht auch der Vertrag der Schlüssel.

import { useSyncExternalStore } from 'react'
import { safeSetItem } from './storage'

export type Werte = Record<string, unknown>
export interface SettingsMutation { id: string; ts: string; changes: Werte }
interface Offen extends SettingsMutation { sent?: boolean }  // sent nur lokal, nie in sync.json
export interface SettingsResult { id: string; ts: string; keys: string[]; ok: boolean; reason?: string }
export type Grenzen = Record<string, [number, number]>
export interface AppSettingsStand {
  /** null: der Mac hat noch keinen Stand gesendet. Sonst mit den eigenen, noch offenen Änderungen. */
  values: Werte | null
  limits: Grenzen
  results: SettingsResult[]
  offen: Offen[]
}
export type Status = { art: 'ungesendet' | 'gesendet' } | { art: 'abgelehnt'; grund: string } | null

const STATE_KEY = 'app_settings_view'
const QUEUE_KEY = 'pending_settings_mutations'
const RESULTS_VOLL = 20   // settings_sync.MAX_RESULTS

const istObjekt = (v: unknown): v is Werte => !!v && typeof v === 'object' && !Array.isArray(v)
const listeners = new Set<() => void>()
let snapshot: { raw: string; stand: AppSettingsStand } | null = null

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function readJson(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}

function write(key: string, value: unknown): boolean {
  const ok = safeSetItem(key, JSON.stringify(value))
  listeners.forEach(l => l())
  return ok
}

const istEintrag = (m: unknown): m is Offen =>
  istObjekt(m) && typeof m.id === 'string' && typeof m.ts === 'string' && istObjekt(m.changes)

export function pendingSettings(): Offen[] {
  const list = readJson(QUEUE_KEY)
  return Array.isArray(list) ? list.filter(istEintrag) : []
}

function results(view: unknown): SettingsResult[] {
  const list = istObjekt(view) ? view.results : null
  return Array.isArray(list) ? list.filter(r => istObjekt(r) && typeof r.id === 'string' && Array.isArray(r.keys)) as unknown as SettingsResult[] : []
}

function mitOffenen(values: Werte, offen: Offen[]): Werte {
  const out = { ...values }
  for (const { changes } of offen) {
    for (const [k, v] of Object.entries(changes)) {
      if (k !== 'roll_off') { out[k] = v; continue }
      const wochen = new Set(Array.isArray(out.roll_off) ? out.roll_off as string[] : [])
      for (const [w, aus] of Object.entries(istObjekt(v) ? v : {})) if (aus) wochen.add(w); else wochen.delete(w)
      out.roll_off = [...wochen].sort()
    }
  }
  return out
}

/** Stand vom Mac plus eigene Warteschlange. Gleiche Daten liefern dasselbe Objekt. */
export function currentAppSettings(): AppSettingsStand {
  let raw = ''
  try { raw = `${localStorage.getItem(STATE_KEY)}|${localStorage.getItem(QUEUE_KEY)}` } catch { /* gesperrter Speicher */ }
  if (snapshot?.raw !== raw) {
    const view = readJson(STATE_KEY), offen = pendingSettings()
    snapshot = { raw, stand: {
      values: istObjekt(view) && istObjekt(view.values) ? mitOffenen(view.values, offen) : null,
      limits: istObjekt(view) && istObjekt(view.limits) ? view.limits as Grenzen : {},
      results: results(view), offen,
    } }
  }
  return snapshot.stand
}

export function useAppSettings(): AppSettingsStand {
  return useSyncExternalStore(subscribe, currentAppSettings)
}

/** Was mit der jüngsten Änderung an diesen Schlüsseln passiert ist; null = nichts offen, nichts abgelehnt. */
export function statusOf(keys: readonly string[], stand: AppSettingsStand): Status {
  const offen = stand.offen.filter(m => keys.some(k => k in m.changes))
  if (offen.length) return { art: offen.every(m => m.sent) ? 'gesendet' : 'ungesendet' }
  const letztes = stand.results.filter(r => keys.some(k => r.keys.includes(k))).at(-1)
  return letztes && !letztes.ok ? { art: 'abgelehnt', grund: letztes.reason ?? 'Die Änderung wurde nicht übernommen.' } : null
}

/** Änderung einreihen; false, wenn der Gerätespeicher voll ist. Zeitstempel steigen je Gerät immer. */
export function queueSettings(changes: Werte): boolean {
  const queue = pendingSettings()
  const letzter = Math.max(0, ...queue.map(m => Date.parse(m.ts) || 0))
  const ts = new Date(Math.max(Date.now(), letzter + 1)).toISOString()
  return write(QUEUE_KEY, [...queue, { id: crypto.randomUUID(), ts, changes }])
}

/** Remote-Warteschlange plus eigene Einträge, die dort und in den Ergebnissen noch fehlen. */
export function mergeSettingsQueue(remote: unknown, local: Offen[], view?: unknown): SettingsMutation[] {
  const list: SettingsMutation[] = Array.isArray(remote) ? remote : []
  const bekannt = new Set([...list, ...results(view)].map(m => m?.id))
  return [...list, ...local.filter(m => !bekannt.has(m.id)).map(({ id, ts, changes }) => ({ id, ts, changes }))]
}

export function markSettingsSent(ids: readonly string[]): void {
  write(QUEUE_KEY, pendingSettings().map(m => ids.includes(m.id) ? { ...m, sent: true } : m))
}

/**
 * Geladenen Stand übernehmen und verarbeitete eigene Einträge entfernen. Gesendetes, das älter ist als die volle
 * Ergebnisliste und in keiner Warteschlange mehr steht, gilt auch als verarbeitet.
 * Rückgabe: Einträge, die noch in keiner Remote-Warteschlange liegen.
 */
export function adoptSettings(sync: { profile?: unknown; settingsMutations?: unknown }): Offen[] {
  const view = sync.profile
  const gueltig = istObjekt(view) && istObjekt(view.values)
  const gesichert = gueltig && (JSON.stringify(view) === JSON.stringify(readJson(STATE_KEY)) || write(STATE_KEY, view))
  const remote = new Set((Array.isArray(sync.settingsMutations) ? sync.settingsMutations : []).map(m => m?.id))
  const fertig = gueltig ? results(view) : []
  const ids = new Set(fertig.map(r => r.id))
  const aelteste = Math.min(...fertig.map(r => Date.parse(r.ts) || 0))
  const queue = pendingSettings()
  const offen = queue.filter(m => !ids.has(m.id)
    && !(m.sent && !remote.has(m.id) && fertig.length >= RESULTS_VOLL && Date.parse(m.ts) < aelteste))
    .map(m => remote.has(m.id) && !m.sent ? { ...m, sent: true } : m)
  if ((gesichert || offen.length === queue.length) && JSON.stringify(offen) !== JSON.stringify(queue)) write(QUEUE_KEY, offen)
  return offen.filter(m => !remote.has(m.id))
}
