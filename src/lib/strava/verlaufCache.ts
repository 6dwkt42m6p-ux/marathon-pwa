// Inhalt: Verläufe und Runden je Aktivität in IndexedDB; localStorage (rund 5 MB) bleibt für Notizen und Plan frei.
// Einstieg: liesVerlauf/liesRunden, merkeVerlauf/merkeRunden, kappeVerlaeufe, loescheVerlaeufe (Trennen),
//   zieheVerlaeufeUm (App-Start: Altbestand aus localStorage übernehmen), verlaufStand.
// Regeln: importiert ../ablage, ./cache. Gleiche Schlüssel wie früher in localStorage; ohne IndexedDB dient
//   localStorage weiter als Ablage. Nichts hier wirft: alles lässt sich erneut von Strava laden.

import { liesAblage, loescheAblage, loescheAblageBereich, schluesselAblage, schreibeAblage } from '../ablage'
import {
  _cacheLaps, _cacheStream, _loadCachedLaps, _loadCachedStream, capStreamLapsCaches, LAPS_CACHE_KEY,
  neuesteAktivitaeten, STREAM_CACHE_KEY, STREAM_CACHE_MAX,
} from './cache'
import type { ActivityStreams } from './types'

const PRAEFIXE = ['_strava_stream_', '_strava_laps_']
type Runden = NonNullable<ReturnType<typeof _loadCachedLaps>>

// Steigt beim Trennen: was davor begonnen hat, darf danach nichts mehr ablegen.
let _stand = 0
export const verlaufStand = (): number => _stand

// Antwortet die Datenbank nicht, kostet jeder Zugriff die volle Frist; eine Weile ohne sie auskommen.
const PAUSE_MS = 60_000
let _pauseBis = 0
const nutzbar = (): boolean => Date.now() >= _pauseBis

async function lies<T>(key: string, alt: T | null): Promise<T | null> {
  if (alt || !nutzbar()) return alt
  try { return (await liesAblage(key) as T | undefined) ?? null }
  catch { _pauseBis = Date.now() + PAUSE_MS; return null }
}
export const liesVerlauf = (id: number) => lies<ActivityStreams>(STREAM_CACHE_KEY(id), _loadCachedStream(id))
export const liesRunden = (id: number) => lies<Runden>(LAPS_CACHE_KEY(id), _loadCachedLaps(id))

async function merke(key: string, wert: unknown, stand: number, ersatz: () => void): Promise<void> {
  if (stand !== _stand) return
  try {
    if (!nutzbar()) throw new Error('pausiert')
    await schreibeAblage(key, wert)
    if (stand !== _stand) await loescheAblage(key)
  } catch { if (stand === _stand) ersatz() }
}
export const merkeVerlauf = (id: number, s: ActivityStreams, stand = _stand) =>
  merke(STREAM_CACHE_KEY(id), s, stand, () => _cacheStream(id, s))
export const merkeRunden = (id: number, r: Runden, stand = _stand) =>
  merke(LAPS_CACHE_KEY(id), r, stand, () => _cacheLaps(id, r))

export async function kappeVerlaeufe(max = STREAM_CACHE_MAX): Promise<void> {
  capStreamLapsCaches(max)
  const behalten = neuesteAktivitaeten(max)
  if (!behalten || !nutzbar()) return
  try {
    for (const k of await schluesselAblage()) {
      const p = PRAEFIXE.find(x => k.startsWith(x))
      if (p && !behalten.has(k.slice(p.length))) await loescheAblage(k)
    }
  } catch { /* beim nächsten Mal */ }
}

export async function loescheVerlaeufe(): Promise<void> {
  _stand++
  try { await Promise.all(PRAEFIXE.map(loescheAblageBereich)) } catch { /* der nächste App-Start löscht erneut */ }
}

/** Übernimmt je Schlüssel einzeln; der alte verschwindet erst nach bestätigtem Schreiben. Abbruch ist unschädlich. */
export async function zieheVerlaeufeUm(): Promise<void> {
  const stand = _stand
  const alte = Object.keys(localStorage).filter(k => PRAEFIXE.some(p => k.startsWith(p)))
  for (const k of alte) {
    if (stand !== _stand || !nutzbar()) return
    const id = Number(k.slice(k.lastIndexOf('_') + 1))
    const wert = k.startsWith(PRAEFIXE[0]) ? _loadCachedStream(id) : _loadCachedLaps(id)
    if (!wert) continue  // unlesbar oder inzwischen weg
    try { await schreibeAblage(k, wert) } catch { return }
    if (stand !== _stand) { await loescheAblage(k).catch(() => {}); return }
    localStorage.removeItem(k)
  }
}
