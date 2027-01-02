// Inhalt: Gerätekopie des zuletzt geladenen sync.json-Stands und dessen Aktualität für die Anzeige.
// Einstieg: liesKopie, sichereKopie, loescheKopie (nur githubSync ruft sie); useAbgleich -> Abgleich (Hook).
// Regeln: Die Kopie dient nur der Anzeige. Sie trägt bewusst keine sha, damit sie nie Grundlage eines Pushs
//   werden kann. Lesen wirft nie; Ungültiges zählt als nicht vorhanden.

import { useSyncExternalStore } from 'react'
import { liesAblage, loescheAblage, schreibeAblage } from './ablage'
import { parseMacLauf, type MacLauf } from './macLauf'
import type { SyncData } from './githubSync'

const KEY = 'sync_kopie'
const VERSION = 1
const ALT_AB_MS = 5 * 60_000  // jüngere Stände gelten während einer Auffrischung weiter als frisch

export interface Kopie { data: SyncData; geladenAm: number }

export interface Abgleich {
  /** laedt: Auffrischung läuft; alt: die letzte Auffrischung ist gescheitert. */
  zustand: 'unbekannt' | 'laedt' | 'frisch' | 'alt'
  geladenAm: number | null
  fehler: unknown
  /** Zustand des Hintergrundlaufs aus demselben Stand (T-366) */
  mac: MacLauf | null
}

const LEER: Abgleich = { zustand: 'unbekannt', geladenAm: null, fehler: null, mac: null }
let _stand = LEER
const _hoerer = new Set<() => void>()

function setze(neu: Partial<Abgleich>): void {
  _stand = { ..._stand, ...neu }
  _hoerer.forEach(h => h())
}

export const aktuellerAbgleich = (): Abgleich => _stand
export function useAbgleich(): Abgleich {
  return useSyncExternalStore(h => { _hoerer.add(h); return () => { _hoerer.delete(h) } }, aktuellerAbgleich)
}

export function meldeLaden(): void {
  if (_stand.geladenAm === null || Date.now() - _stand.geladenAm > ALT_AB_MS) setze({ zustand: 'laedt' })
}
export const meldeFrisch = (data: SyncData): void =>
  setze({ zustand: 'frisch', geladenAm: Date.now(), fehler: null, mac: parseMacLauf(data.runner) })
export const meldeAlt = (fehler: unknown): void => setze({ zustand: 'alt', fehler })

const istObjekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function pruefe(roh: unknown): Kopie | null {
  if (!istObjekt(roh) || roh.v !== VERSION || !istObjekt(roh.data)) return null
  if (typeof roh.geladenAm !== 'number' || !Number.isFinite(roh.geladenAm)) return null
  const plan = roh.data.plan
  if (plan != null) {
    if (!istObjekt(plan) || !Array.isArray(plan.weeks)) return null
    if (!plan.weeks.every(w => istObjekt(w) && typeof w.week_start === 'string' && Array.isArray(w.sessions))) return null
  }
  return { data: roh.data as SyncData, geladenAm: roh.geladenAm }
}

export async function liesKopie(): Promise<Kopie | null> {
  try {
    const kopie = pruefe(await liesAblage(KEY))
    if (kopie && _stand.geladenAm === null) setze({ geladenAm: kopie.geladenAm, mac: parseMacLauf(kopie.data.runner) })
    return kopie
  } catch { return null }
}

export async function sichereKopie(data: SyncData): Promise<void> {
  try { await schreibeAblage(KEY, { v: VERSION, geladenAm: Date.now(), data }) } catch { /* verzichtbar */ }
}

export async function loescheKopie(): Promise<void> {
  _stand = LEER
  _hoerer.forEach(h => h())
  try { await loescheAblage(KEY) } catch { /* ohne Token wird sie nie gelesen, der nächste Start löscht erneut */ }
}
