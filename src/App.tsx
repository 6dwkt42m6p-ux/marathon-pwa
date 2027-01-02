// Inhalt: App-Rahmen — Geräte-Sync, Strava-Sync und Einstellungen; die Anzeige liegt in ui/shell/NeueAnsicht.
import { useState, useEffect } from 'react'
import { loadSettings, saveSettings, isUsingDefaultSettings, mergeRemoteSettings, applyRemoteWeekOverrides } from './lib/storage'
import type { AppSettings } from './lib/storage'
import NeueAnsicht from './ui/shell/NeueAnsicht'
import Fehlergrenze from './ui/shell/Fehlergrenze'
import { hasToken, fetchSync, fetchSyncFresh, ladeSyncKopie, onAppResume, type SyncData } from './lib/githubSync'
import { flushPendingSync } from './lib/syncActions'
import { syncActivities, getValidToken, secsSinceLastSync, SYNC_MIN_INTERVAL_SEC, type SyncedThreshold, getStorageWarning, clearStorageWarning } from './lib/strava'
import { selectEffectiveVdot } from './lib/vdot'

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings)
  const [online, setOnline] = useState(navigator.onLine)
  // Incremented after every successful syncActivities — signals Today/Plan to re-read the cache.
  const [activitiesVersion, setActivitiesVersion] = useState(0)
  // T-123: VDOT from desktop sync.json plan (authoritative when present).
  // null = no sync yet; falls back to settings.vdot in effectiveVdot.
  const [syncedVdot, setSyncedVdot] = useState<number | null>(null)
  // T-125: FTP from desktop sync.json plan — null until sync arrives.
  // No local FTP fallback needed: without synced FTP, Ride-factor path stays active.
  const [syncedFtp, setSyncedFtp] = useState<number | null>(null)
  const [syncedThreshold, setSyncedThreshold] = useState<SyncedThreshold | null>(null)

  useEffect(() => {
    const handleOnline  = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online',  handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online',  handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // App-level Strava activity sync: runs on mount and on visibility regain
  // (e.g. user switches back to app after completing a run).
  // Uses a 60s TTL so rapid focus flicker doesn't spam the Strava API.
  useEffect(() => {
    let mounted = true

    function trySync() {
      if (!online) return
      if (secsSinceLastSync() < SYNC_MIN_INTERVAL_SEC) return
      getValidToken().then(token => {
        if (!token || !mounted) return
        syncActivities(52)
          .then(fresh => {
            if (mounted && fresh && fresh.length > 0) setActivitiesVersion(v => v + 1)
          })
          .catch(() => { /* offline or 429 — keep existing cache, no crash */ })
      }).catch(() => {})
    }

    trySync()  // on mount

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') trySync()
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      mounted = false
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [online])  // re-register when online state changes so trySync sees current value

  // Pull sync data from GitHub and apply — on startup and (T-335) on app resume / back online.
  useEffect(() => {
    let mounted = true
    let frisch = false
    const uebernimm = ({ plan }: SyncData) => {
      // T-123: capture desktop-derived VDOT as canonical source
      if (plan?.vdot) setSyncedVdot(plan.vdot)
      // T-125: capture FTP from synced plan (null when not set on Desktop)
      if (plan?.ftp != null && plan.ftp > 0) setSyncedFtp(plan.ftp)
      // T-138: capture threshold from synced plan for rTSS/hrTSS in PWA
      setSyncedThreshold((plan?.threshold as SyncedThreshold | undefined) ?? null)
    }
    // Aus der Gerätekopie nur Anzeigewerte; Einstellungen, Tausche und Flush brauchen den frischen Stand.
    void ladeSyncKopie().then(k => { if (mounted && !frisch && k) uebernimm(k.data) })
    const pull = (initial: boolean) => {
      if (!hasToken()) return
      ;(initial ? fetchSync() : fetchSyncFresh()).then(result => {
        if (!mounted || !result) return
        const { data } = result
        frisch = true
        uebernimm(data)
        // Apply remote settings if they exist (remote wins on first load only: a resume must not
        // overwrite settings the user has just changed).
        // T-182 Phase B review fix (Bug 2): mergeRemoteSettings strips null/undefined remote
        // values before merging — a blind spread let `raceDate1: null` (Event 1 disabled on the
        // Desktop) land in the non-nullable AppSettings.raceDate1 and corrupt the race dates.
        if (initial && data.settings) {
          const merged = mergeRemoteSettings(loadSettings(), data.settings)
          saveSettings(merged)
          setSettings(merged)
        }
        // Apply week overrides from remote into localStorage.
        // T-260 P-06: always (a missing field = no swaps remote) — remote is SSoT for non-pending
        // weeks; still-pending local swaps (push failed/offline) are re-pushed once.
        applyRemoteWeekOverrides(data.weekOverrides)
        // T-156/T-260/T-297: pending week swaps + remaining note mutations in ONE push (two parallel
        // PUTs on the same sha → 409). Best-effort, fire-and-forget: never rejects, markers only
        // after success; one attempt, no retry, no new timer/poll.
        void flushPendingSync(data, result.sha)
      }).catch(() => { /* silent — sync is best-effort */ })
    }
    pull(true)
    const unsubscribe = onAppResume(() => pull(false))
    return () => { mounted = false; unsubscribe() }
  }, [])

  function handleSettingsUpdate(s: AppSettings) {
    saveSettings(s)
    setSettings(s)
  }

  // T-123: single canonical VDOT — desktop sync wins, settings.vdot is offline fallback.
  const effectiveVdot = selectEffectiveVdot(syncedVdot, settings.vdot)
  // T-158(b): true when no coach_settings saved AND no sync available → DEFAULTS.vdot in use.
  // Form shows a hint so a fresh-install user isn't misled by the hardcoded default.
  const usingDefaultVdot = !syncedVdot && isUsingDefaultSettings()

  // T-163: storage warning — set when saveCachedActivities couldn't persist even after eviction.
  // Read once on mount; user dismisses via close button which calls clearStorageWarning().
  const [storageWarning, setStorageWarning] = useState<string | null>(() => getStorageWarning())

  const ersatz = (
    <div className="tab-loading" role="alert">
      <p>Die App lässt sich gerade nicht anzeigen.</p>
      <button type="button" className="btn-small" onClick={() => window.location.reload()}>Neu laden</button>
    </div>
  )
  return (
    <Fehlergrenze ersatz={ersatz}>
      <NeueAnsicht
        settings={settings} onUpdate={handleSettingsUpdate} activitiesVersion={activitiesVersion}
        effectiveVdot={effectiveVdot} vdotSynchron={syncedVdot !== null} usingDefaultVdot={usingDefaultVdot}
        syncedFtp={syncedFtp} syncedThreshold={syncedThreshold} online={online}
        speicherWarnung={storageWarning} onWarnungZu={() => { clearStorageWarning(); setStorageWarning(null) }}
      />
    </Fehlergrenze>
  )
}
