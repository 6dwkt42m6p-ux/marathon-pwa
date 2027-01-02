// Inhalt: Zustand und Aktionen für Geräte-Sync (GitHub-Token) und Verletzungspause, (T-351).
// Einstieg: useGeraeteSync, genutzt von ui/profil.

import { useState, useEffect } from 'react'
import { localISODate } from '../lib/strava'
import { fehlerText } from '../lib/fehlerText'
import { getToken, setToken, clearToken, hasToken, fetchSync, ladeSyncKopie, letzterStand, SyncAccessError, type SyncData } from '../lib/githubSync'
import { pushInjuryMutation, flushPendingSync } from '../lib/syncActions'
import {
  buildStartMutation, buildEndMutation, loadPendingMutation, clearPendingMutation, resolvePendingMutation,
  type RawInjuryBreak, type InjuryBreakMutation, type InjurySeverity,
} from '../lib/injury'

// T-297 FL1: pushInjuryMutation → false (kein Token, auch wenn er während des Fetch entfernt wurde).
const INJ_NOT_SENT = 'Kein GitHub-Token — Eingabe nicht gesendet.'

export function useGeraeteSync() {
  // GitHub Sync state
  const [ghToken,    setGhToken]   = useState(getToken())
  const [ghSyncing,  setGhSyncing] = useState(false)
  const [ghMsg,      setGhMsg]     = useState<string | null>(null)
  const [ghErr,      setGhErr]     = useState<string | null>(null)

  // T-132: Verletzungspausen — synced state + pending optimistic overlay
  const [injuryBreaks,  setInjuryBreaks]  = useState<RawInjuryBreak[]>([])
  const [pausenFrisch,  setPausenFrisch]  = useState(false)  // false: Anzeige aus der Gerätekopie, kein Beenden
  const [injuryPending, setInjuryPending] = useState<InjuryBreakMutation | null>(loadPendingMutation)
  const [injStart,    setInjStart]    = useState(localISODate(new Date()))
  const [injDays,     setInjDays]     = useState(9)
  const [injSeverity, setInjSeverity] = useState<InjurySeverity>('minor')
  const [injNote,     setInjNote]     = useState('')
  const [injBusy,     setInjBusy]     = useState(false)
  const [injErr,      setInjErr]      = useState<string | null>(null)
  const [injMsg,      setInjMsg]      = useState<string | null>(null)

  useEffect(() => {
    if (!hasToken()) return
    let mounted = true
    let frisch = false
    const pausen = (data: SyncData) => (data.plan?.injury_breaks ?? []) as RawInjuryBreak[]
    const sitzung = letzterStand()
    void (sitzung ? Promise.resolve({ data: sitzung }) : ladeSyncKopie()).then(k => {
      if (mounted && !frisch && k) setInjuryBreaks(pausen(k.data))
    })
    fetchSync().then(result => {
      if (!mounted || !result) return
      frisch = true
      const breaks = pausen(result.data)
      setInjuryBreaks(breaks)
      setPausenFrisch(true)
      const pending = loadPendingMutation()
      if (pending) {
        const resolution = resolvePendingMutation(pending, breaks, result.data)
        if (resolution === 'applied') {
          clearPendingMutation()
          setInjuryPending(null)
        } else if (resolution === 'discarded') {
          clearPendingMutation()
          setInjuryPending(null)
          setInjMsg('Eingabe vom Mac verworfen (Pause existierte bereits).')
        }
      }
    }).catch(e => {
      // best-effort wie App.tsx — aber fehlender Token-Zugriff aufs private Repo (T-264) muss sichtbar sein
      if (mounted && e instanceof SyncAccessError) setGhErr(e.message)
    })
    return () => { mounted = false }
  }, [])

  async function handleStartInjuryBreak() {
    setInjBusy(true); setInjErr(null)
    try {
      const mutation = buildStartMutation(injStart, injDays, injSeverity, injNote)
      // T-282: fetch(force) → push mit 409-Rebuild → Pending-Marker nach Erfolg; Fehler → injErr.
      // T-297: Overlay nur, wenn wirklich gesendet (ohne Token false, Buttons sind dann ohnehin aus).
      if (await pushInjuryMutation(mutation)) {
        setInjuryPending(mutation)
        setInjNote('')
      } else setInjErr(INJ_NOT_SENT)
    } catch (e) {
      setInjErr(fehlerText(e))
    } finally {
      setInjBusy(false)
    }
  }

  async function handleEndInjuryBreak(breakId: string) {
    setInjBusy(true); setInjErr(null)
    try {
      const mutation = buildEndMutation(breakId, localISODate(new Date()))
      if (await pushInjuryMutation(mutation)) setInjuryPending(mutation)
      else setInjErr(INJ_NOT_SENT)
    } catch (e) {
      setInjErr(fehlerText(e))
    } finally {
      setInjBusy(false)
    }
  }

  async function handleGhSync() {
    setGhSyncing(true); setGhErr(null); setGhMsg(null)
    try {
      const result = await fetchSync(true)  // force: bypass TTL cache on explicit refresh
      if (result) {
        setInjuryBreaks((result.data.plan?.injury_breaks ?? []) as RawInjuryBreak[])
        setPausenFrisch(true)
        setGhMsg(`Abgeglichen, zuletzt geändert: ${result.data.lastDevice === 'streamlit' ? 'Mac' : result.data.lastDevice ?? '?'} ${result.data.lastModified ? new Date(result.data.lastModified).toLocaleString('de-DE') : ''}`)
        // T-152: resolve any pending mutation against fresh sync data so a manual
        // sync clears the overlay without requiring an app restart.
        const pending = loadPendingMutation()
        if (pending) {
          const breaks = (result.data.plan?.injury_breaks ?? []) as RawInjuryBreak[]
          const resolution = resolvePendingMutation(pending, breaks, result.data)
          if (resolution === 'applied') {
            clearPendingMutation()
            setInjuryPending(null)
          } else if (resolution === 'discarded') {
            clearPendingMutation()
            setInjuryPending(null)
            setInjMsg('Eingabe vom Mac verworfen (Pause existierte bereits).')
          }
        }
        // T-156/T-260 P-04, D-070: re-push pending note mutations AND week swaps in one push
        // (best-effort, fire-and-forget — flushPendingSync never rejects; SyncAccessError of the
        // manual sync itself still surfaces via the catch below, T-264).
        void flushPendingSync(result.data, result.sha)
      } else {
        setGhMsg('Noch keine Sync-Daten vorhanden.')
      }
    } catch (e) { setGhErr(fehlerText(e)) }
    finally { setGhSyncing(false) }
  }

  function handleSaveToken() {
    // T-170: setToken can fail on quota-exhaustion — don't claim success it didn't achieve.
    if (setToken(ghToken)) {
      setGhErr(null)
      setGhMsg('Token gespeichert.')
      setTimeout(() => setGhMsg(null), 2000)
    } else {
      setGhErr('Speicher voll — Token konnte nicht gespeichert werden.')
    }
  }

  function handleClearToken() {
    clearToken()
    setGhToken('')
    setGhMsg(null)
  }

  return {
    ghToken, setGhToken, ghSyncing, ghMsg, ghErr, handleGhSync, handleSaveToken, handleClearToken,
    injuryBreaks, pausenFrisch, injuryPending, injStart, setInjStart, injDays, setInjDays, injSeverity, setInjSeverity,
    injNote, setInjNote, injBusy, injErr, injMsg, handleStartInjuryBreak, handleEndInjuryBreak,
  }
}
