// Inhalt: verständliche deutsche Meldung zu einem gefangenen Fehler (Netz, Strava, GitHub).
// Einstieg: fehlerText(e) — für Hooks und Oberfläche; lib-Module werfen weiter ihre eigenen Fehler.
// Regeln: nie Rohtexte durchreichen; nur Meldungen, die schon für Nutzer geschrieben sind, bleiben stehen.

import { SyncAccessError } from './githubSync'
import { isAuthenticated, StravaRateLimitError } from './strava'

export function fehlerText(e: unknown): string {
  if (e instanceof SyncAccessError) return e.message
  if (e instanceof StravaRateLimitError) return 'Strava lässt gerade keine weiteren Abrufe zu. Versuche es in etwa 15 Minuten noch einmal.'
  const { name = '', message = '' } = (e ?? {}) as { name?: string; message?: string }
  if (name === 'TimeoutError' || name === 'AbortError') return 'Die Verbindung hat zu lange gedauert. Versuche es noch einmal.'
  // Chrome, Safari, Firefox; andere TypeErrors sind Programmfehler.
  if (name === 'TypeError' && /failed to fetch|load failed|networkerror/i.test(message)) return 'Keine Verbindung. Prüfe das Internet und versuche es noch einmal.'
  if (message === 'Not authenticated') return isAuthenticated()
    ? 'Die Anmeldung bei Strava ließ sich gerade nicht erneuern. Versuche es später noch einmal.'
    : 'Die Strava-Verbindung ist abgelaufen oder wurde widerrufen. Bitte im Profil neu verbinden.'
  if (message.startsWith('Konflikt beim Speichern')) return message
  const dienst = message.match(/^(Strava|GitHub)\D*(\d{3})$/)
  if (dienst) return `${dienst[1]} antwortet gerade nicht richtig (Fehler ${dienst[2]}). Versuche es später noch einmal.`
  return 'Das hat nicht geklappt. Versuche es später noch einmal.'
}
