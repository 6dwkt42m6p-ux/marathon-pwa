// Inhalt: Zustand und Aktionen der Strava-Verbindung samt OAuth-Rückkehr, aus Settings.tsx (T-351).
// Einstieg: useStravaVerbindung, genutzt von der alten Settings-Ansicht und ui/profil.

import { useState, useEffect } from 'react'
import {
  isAuthenticated, getAuthUrl, exchangeCode, clearTokens, parseOAuthCallback, STRAVA_REAUTH_KEY,
  syncActivities, loadTokens, getCachedActivities, loadLastSyncTimestamp,
} from '../lib/strava'

export function useStravaVerbindung() {
  // Strava state
  const [authed,    setAuthed]   = useState(isAuthenticated())
  const [syncing,   setSyncing]  = useState(false)
  const [syncMsg,   setSyncMsg]  = useState<string | null>(null)
  const [stravaErr, setStravaErr] = useState<string | null>(() => {
    try { return localStorage.getItem(STRAVA_REAUTH_KEY) && !isAuthenticated()
      ? 'Strava-Verbindung abgelaufen oder widerrufen — bitte neu verbinden.' : null } catch { return null }
  })
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(loadLastSyncTimestamp)
  const [online,    setOnline]   = useState(navigator.onLine)

  useEffect(() => {
    const up = () => setOnline(true)
    const dn = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', dn)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', dn) }
  }, [])

  // Handle OAuth redirect — exchange code, then auto-sync
  useEffect(() => {
    const cb = authed ? null : parseOAuthCallback(window.location.search)
    if (cb) {
      // T-259 P-09: URL sofort bereinigen (auch im Fehlerpfad) — sonst tauscht jeder Re-Mount
      // denselben verbrauchten Code erneut.
      window.history.replaceState({}, '', window.location.pathname)
    }
    if (cb && 'error' in cb) setStravaErr(cb.error)
    else if (cb) {
      exchangeCode(cb.code)
        .then(async () => {
          setAuthed(true)
          setSyncing(true)
          try {
            await syncActivities(52)
            setLastSyncTime(new Date())
            setSyncMsg('Aktivitäten synchronisiert ✓')
            setTimeout(() => setSyncMsg(null), 4000)
          } catch (e) {
            setStravaErr(`Sync fehlgeschlagen: ${String(e)}`)
          } finally {
            setSyncing(false)
          }
        })
        .catch(e => {
          const msg = String(e)
          // T-170: exchangeCode() throws this specific marker when the login succeeded but
          // the OAuth token could not be persisted (quota) — the "schlimmster Fall" from the
          // ticket (silent logout). Distinct message so the user knows to free up storage,
          // not retry the connection.
          if (msg.includes('storage_quota'))
            setStravaErr('Login erfolgreich, aber der Speicher ist voll — die Verbindung wurde NICHT gespeichert. Bitte Speicher leeren und erneut verbinden.')
          else if (msg.includes('401'))
            setStravaErr('Verbindung fehlgeschlagen — Client-Credentials ungültig. GitHub Secrets prüfen.')
          else if (msg.includes('400'))
            setStravaErr('Verbindung fehlgeschlagen — Redirect URI stimmt nicht überein.')
          else
            setStravaErr(`Verbindung fehlgeschlagen: ${msg}`)
        })
    }
  }, [authed])

  function handleStravaConnect() {
    window.location.href = getAuthUrl()
  }

  function handleStravaDisconnect() {
    clearTokens()
    setAuthed(false)
    setSyncMsg(null)
    setStravaErr(null)
  }

  async function handleStravaSync() {
    if (!online) { setStravaErr('Kein Internet — Sync nicht möglich.'); return }
    setSyncing(true)
    setStravaErr(null)
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Timeout — Verbindung prüfen und erneut versuchen')), 30_000)
    )
    try {
      const acts = await Promise.race([syncActivities(52), timeout])
      setLastSyncTime(new Date())
      setSyncMsg(`${acts.length} Aktivitäten synchronisiert`)
      setTimeout(() => setSyncMsg(null), 3000)
    } catch (e) {
      // T-259 P-08: Refresh abgelehnt (400/401) -> getValidToken hat die Tokens gelöscht.
      if (!isAuthenticated()) {
        setAuthed(false)
        setStravaErr('Strava-Verbindung abgelaufen oder widerrufen — bitte neu verbinden.')
      } else setStravaErr(String(e))
    } finally {
      setSyncing(false)
    }
  }

  const tokens     = loadTokens()
  const athleteName = tokens?.athlete ? `${tokens.athlete.firstname} ${tokens.athlete.lastname}` : null
  const tokenExpiry = tokens?.expires_at
    ? new Date(tokens.expires_at * 1000).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null
  const cachedCount = getCachedActivities().length

  function formatLastSync(d: Date): string {
    const now   = new Date()
    const today = now.toDateString() === d.toDateString()
    const yesterday = new Date(now.getTime() - 86400 * 1000).toDateString() === d.toDateString()
    const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    if (today)     return `heute ${time}`
    if (yesterday) return `gestern ${time}`
    return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  }

  return {
    authed, syncing, syncMsg, stravaErr, lastSyncTime, online, athleteName, tokenExpiry, cachedCount,
    formatLastSync, handleStravaConnect, handleStravaDisconnect, handleStravaSync,
  }
}
