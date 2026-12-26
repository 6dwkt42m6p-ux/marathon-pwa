import { useState, useEffect, lazy, Suspense } from 'react'
import { loadSettings, saveSettings, isUsingDefaultSettings, mergeRemoteSettings, applyRemoteWeekOverrides } from './lib/storage'
import type { AppSettings } from './lib/storage'
import TodayWorkout from './components/TodayWorkout'
import TrainingPlan from './components/TrainingPlan'
import VdotPaces from './components/VdotPaces'
import AnsichtSchalter from './components/AnsichtSchalter'
import Fehlergrenze from './ui/shell/Fehlergrenze'
import { ladeNeueAnsicht, speichereNeueAnsicht } from './lib/ansicht'
// T-346: neue Ansicht als eigenes Bundle — wer sie nicht einschaltet, lädt nichts davon.
const NeueAnsicht = lazy(() => import('./ui/shell/NeueAnsicht'))
// T-173: Analysis/Settings/CoachChat lazy-split — dickste Bundle-Brocken (Analysis 1197 Z.,
// Settings 744 Z.) und CoachChat (per COACH_TAB_ENABLED deaktiviert, aber sonst totes
// Bundle-Gewicht). Gemeinsamer <Suspense> in der Tab-Render-Sektion unten.
const Analysis = lazy(() => import('./components/Analysis'))
const Settings = lazy(() => import('./components/Settings'))
// CoachChat import kept intentionally — deaktiviert via COACH_TAB_ENABLED (separate Anthropic-API-Kosten).
// Reaktivierung: COACH_TAB_ENABLED auf true setzen, kein weiterer Code-Aufwand.
const CoachChat = lazy(() => import('./components/CoachChat'))
import { hasToken, fetchSync, fetchSyncFresh, onAppResume } from './lib/githubSync'
import { flushPendingSync } from './lib/syncActions'
import { syncActivities, getValidToken, secsSinceLastSync, SYNC_MIN_INTERVAL_SEC, type SyncedThreshold, getStorageWarning, clearStorageWarning } from './lib/strava'
import { selectEffectiveVdot } from './lib/vdot'
import './App.css'

// WHY false: Coach-Tab deaktiviert wegen separater Anthropic-API-Kosten (unabhaengig von Claude Pro).
// Code (CoachChat.tsx, coachChat.ts, Worker /claude-Route) bleibt vollstaendig erhalten.
// Reaktivierung: diesen Flag auf true setzen — fertig.
const COACH_TAB_ENABLED = false

type Tab = 'today' | 'analyse' | 'plan' | 'paces' | 'coach' | 'settings'

const ALL_TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today',    label: 'Heute',   icon: '🏃' },
  { id: 'analyse',  label: 'Analyse', icon: '📊' },
  { id: 'plan',     label: 'Plan',    icon: '📅' },
  { id: 'paces',    label: 'Paces',   icon: '⚡' },
  { id: 'coach',    label: 'Coach',   icon: '🤖' },
  { id: 'settings', label: 'Settings',icon: '⚙️' },
]

const TABS = COACH_TAB_ENABLED ? ALL_TABS : ALL_TABS.filter(t => t.id !== 'coach')

export default function App() {
  const hasOAuthCode = (() => { const q = new URLSearchParams(window.location.search); return q.has('code') || q.has('error') })()
  const [tab, setTab]           = useState<Tab>(hasOAuthCode ? 'settings' : 'today')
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
    const pull = (initial: boolean) => {
      if (!hasToken()) return
      ;(initial ? fetchSync() : fetchSyncFresh()).then(result => {
        if (!mounted || !result) return
        const { data } = result
        // T-123: capture desktop-derived VDOT as canonical source
        if (data.plan?.vdot) setSyncedVdot(data.plan.vdot)
        // T-125: capture FTP from synced plan (null when not set on Desktop)
        if (data.plan?.ftp != null && data.plan.ftp > 0) setSyncedFtp(data.plan.ftp)
        // T-138: capture threshold from synced plan for rTSS/hrTSS in PWA
        if (data.plan?.threshold) setSyncedThreshold(data.plan.threshold as SyncedThreshold)
        else setSyncedThreshold(null)
        // Apply remote settings if they exist (remote wins on first load only: a resume must not
        // overwrite settings the user has just changed).
        // T-182 Phase B review fix (Bug 2): mergeRemoteSettings strips null/undefined remote
        // values before merging — a blind spread let `raceDate1: null` (Event 1 disabled on the
        // Desktop) land in the non-nullable AppSettings.raceDate1 and corrupt VdotPaces.tsx.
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

  const [neueAnsicht, setNeueAnsicht] = useState(ladeNeueAnsicht)
  function schalteAnsicht(an: boolean) {
    speichereNeueAnsicht(an)
    // Zurück in die alte Ansicht: Hash-Adresse entfernen, dort liegt auch der Schalter.
    window.history.replaceState(null, '', window.location.pathname + window.location.search + (an ? '#/heute' : ''))
    if (!an) setTab('settings')
    setNeueAnsicht(an)
  }

  // T-123: single canonical VDOT — desktop sync wins, settings.vdot is offline fallback.
  const effectiveVdot = selectEffectiveVdot(syncedVdot, settings.vdot)
  // Show "(lokal)" tag in header when falling back to local settings value
  const vdotLabel = syncedVdot
    ? `VDOT ${effectiveVdot.toFixed(1)}`
    : `VDOT ${effectiveVdot.toFixed(1)} (lokal)`
  // T-158(b): true when no coach_settings saved AND no sync available → DEFAULTS.vdot in use.
  // VdotPaces shows a hint so a fresh-install user isn't misled by the hardcoded 47.9 default.
  const usingDefaultVdot = !syncedVdot && isUsingDefaultSettings()

  // T-163: storage warning — set when saveCachedActivities couldn't persist even after eviction.
  // Read once on mount; user dismisses via close button which calls clearStorageWarning().
  const [storageWarning, setStorageWarning] = useState<string | null>(() => getStorageWarning())

  if (neueAnsicht) {
    const zurueck = (
      <div className="tab-loading" role="alert">
        Die neue Ansicht lässt sich gerade nicht laden.
        <button className="btn-primary" onClick={() => schalteAnsicht(false)}>Zur alten Ansicht</button>
      </div>
    )
    return (
      <Fehlergrenze ersatz={zurueck}>
        <Suspense fallback={<div className="tab-loading">Lädt…</div>}>
          <NeueAnsicht
            settings={settings} onUpdate={handleSettingsUpdate} activitiesVersion={activitiesVersion}
            effectiveVdot={effectiveVdot} vdotSynchron={syncedVdot !== null} usingDefaultVdot={usingDefaultVdot}
            syncedFtp={syncedFtp} syncedThreshold={syncedThreshold} online={online}
            speicherWarnung={storageWarning} onWarnungZu={() => { clearStorageWarning(); setStorageWarning(null) }}
            onAlteAnsicht={() => schalteAnsicht(false)}
          />
        </Suspense>
      </Fehlergrenze>
    )
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-title">
          <span className="header-icon">🏆</span>
          <span>Marathon Coach</span>
        </div>
        <div className="header-vdot">{vdotLabel}</div>
      </header>

      {!online && (
        <div className="offline-banner" role="status" aria-live="polite">
          <span className="offline-banner-dot" />
          Offline — Strava-Sync nicht verfügbar
        </div>
      )}

      {storageWarning && (
        <div className="offline-banner" role="alert" aria-live="polite">
          <span className="offline-banner-dot" />
          Speicher voll — Detaildaten aufgeräumt. Bitte Website-Daten bereinigen falls Problem anhält.
          <button
            style={{ marginLeft: 8, background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 'bold' }}
            onClick={() => { clearStorageWarning(); setStorageWarning(null) }}
            aria-label="Warnung schließen"
          >✕</button>
        </div>
      )}

      <main className="app-main">
        {tab === 'today'    && <TodayWorkout settings={settings} activitiesVersion={activitiesVersion} effectiveVdot={effectiveVdot} syncedFtp={syncedFtp} syncedThreshold={syncedThreshold} />}
        {tab === 'plan'     && <TrainingPlan settings={settings} activitiesVersion={activitiesVersion} />}
        {tab === 'paces'    && <VdotPaces    settings={settings} effectiveVdot={effectiveVdot} syncedFtp={syncedFtp} syncedThreshold={syncedThreshold} usingDefaultVdot={usingDefaultVdot} />}
        <Suspense fallback={<div className="tab-loading">Lädt…</div>}>
          {tab === 'analyse'  && <Analysis settings={settings} onGoToSettings={() => setTab('settings')} effectiveVdot={effectiveVdot} syncedFtp={syncedFtp} syncedThreshold={syncedThreshold} />}
          {tab === 'coach'    && COACH_TAB_ENABLED && <CoachChat settings={settings} online={online} />}
          {tab === 'settings' && <><AnsichtSchalter onEin={() => schalteAnsicht(true)} /><Settings settings={settings} onUpdate={handleSettingsUpdate} /></>}
        </Suspense>
      </main>

      <nav className="bottom-nav">
        {TABS.map(t => (
          <button
            key={t.id}
            className={`nav-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span className="nav-icon">{t.icon}</span>
            <span className="nav-label">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
