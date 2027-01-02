// Inhalt: Zustand des Hintergrundlaufs am Mac (`runner` in sync.json) und der Hinweis dazu (T-366).
// Einstieg: parseMacLauf(roh) -> MacLauf | null; macHinweis(lauf, stand) -> Zeilen fürs Banner oder null; zeitText.
// Regeln: rein, kein Netzwerk. `stand` ist die Ladezeit der Daten, nicht die Uhrzeit: Ohne Netz weiß die App
//   nicht, ob der Mac still ist. Den Grund formuliert der Mac (coach_runner.py), hier wird er nur gezeigt.

export interface MacLauf {
  /** Zeit der Meldung; der Mac wiederholt sie spätestens alle 6 Stunden (runner_status.REPORT_EVERY). */
  at: number
  /** letzter Lauf, der gerechnet hat */
  okAt: number | null
  /** blocked: rechnet nicht; strava: rechnet, aber ohne neue Läufe */
  kind: 'ok' | 'blocked' | 'strava'
  text: string
  /** Die Ursache lässt sich hier im Profil beheben. */
  inApp: boolean
}

const STILL_AB_MS = 30 * 3_600_000

export function parseMacLauf(roh: unknown): MacLauf | null {
  if (!roh || typeof roh !== 'object') return null
  const { at, okAt, kind, text, inApp } = roh as Record<string, unknown>
  const zeit = typeof at === 'string' ? Date.parse(at) : NaN
  const ok = typeof okAt === 'string' ? Date.parse(okAt) : NaN
  if (Number.isNaN(zeit) || typeof text !== 'string') return null
  if (kind !== 'ok' && kind !== 'blocked' && kind !== 'strava') return null
  return { at: zeit, okAt: Number.isNaN(ok) ? null : ok, kind, text, inApp: inApp === true }
}

export const zeitText = (ms: number) =>
  new Date(ms).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function macHinweis(lauf: MacLauf | null, stand: number | null): { zeilen: string[]; zumProfil: boolean } | null {
  if (!lauf) return null
  const blockiert = lauf.kind === 'blocked'
  const zeilen: string[] = []
  if (blockiert) zeilen.push(`Der Plan wird nicht aktualisiert. ${lauf.text}`)
  else if (lauf.kind === 'strava') zeilen.push(lauf.text)
  if (stand !== null && stand - lauf.at > STILL_AB_MS) {
    zeilen.push(blockiert ? `Der Mac hat sich zuletzt am ${zeitText(lauf.at)} gemeldet.`
      : `Der Mac hat zuletzt am ${zeitText(lauf.at)} gerechnet. Bitte prüfe, ob er an und online ist.`)
  }
  return zeilen.length ? { zeilen, zumProfil: blockiert && lauf.inApp } : null
}
