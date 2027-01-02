// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { fehlerText } from './fehlerText'
import { SyncAccessError } from './githubSync'
import { StravaRateLimitError } from './strava'

beforeEach(() => localStorage.clear())
it.each<[string, unknown, RegExp]>([
  ['Chrome offline', new TypeError('Failed to fetch'), /^Keine Verbindung/],
  ['Safari offline', new TypeError('Load failed'), /^Keine Verbindung/],
  ['Zeitgrenze', new DOMException('The operation timed out.', 'TimeoutError'), /zu lange/],
  ['Zeitgrenze alt', new DOMException('Fetch is aborted', 'AbortError'), /zu lange/],
  ['Strava-Limit', new StravaRateLimitError(900), /Strava.*15 Minuten/],
  ['Strava-Server', new Error('Strava API error: 503'), /^Strava.*Fehler 503/],
  ['GitHub-Server', new Error('GitHub push 502'), /^GitHub.*Fehler 502/],
  ['kein Zugriff', new SyncAccessError(401), /Token ungültig oder abgelaufen/],
  ['Konflikt', new Error('Konflikt beim Speichern — frischer Stand nicht abrufbar. Bitte erneut versuchen.'), /^Konflikt beim Speichern/],
  ['abgemeldet', new Error('Not authenticated'), /neu verbinden/],
  ['Programmfehler', new TypeError("Cannot read properties of undefined (reading 'x')"), /^Das hat nicht geklappt/],
  ['kein Error', 'irgendwas', /^Das hat nicht geklappt/],
])('%s', (_n, e, muster) => {
  const t = fehlerText(e)
  expect(t).toMatch(muster)
  expect(t).not.toMatch(/Error|undefined|fetch|authenticated/i)
})
it('Anmeldung vorhanden, nur gerade nicht erneuerbar: kein Aufruf zum Neuverbinden', () => {
  localStorage.setItem('strava_tokens', '{"refresh_token":"r"}')
  expect(fehlerText(new Error('Not authenticated'))).not.toMatch(/neu verbinden/)
})
