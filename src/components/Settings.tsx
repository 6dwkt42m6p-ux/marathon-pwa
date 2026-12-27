// Inhalt: Einstellungen — Strava-OAuth, GitHub-Sync, Verletzungspause, VDOT-Rechner, Glossar.
// Einstieg: default export Settings.
// Regeln: Aktions-Buttons persistieren sofort (saveSettings + onUpdate im selben Handler).

import { useState } from 'react'
import type { AppSettings } from '../lib/storage'
import { saveSettings, resolvePreRaceEnabled } from '../lib/storage'
import { vdotFromRace, buildPaceTable } from '../lib/vdot'
import { REDIRECT_URI, localISODate } from '../lib/strava'
import { hasToken, SYNC_REPO } from '../lib/githubSync'
import { pushSettings } from '../lib/syncActions'
import { activeInjuryBreak, effectiveWindow, type InjurySeverity } from '../lib/injury'
import { GLOSSARY, label as glossaryLabel } from '../lib/glossary'
import { useGeraeteSync } from './useGeraeteSync'
import { useStravaVerbindung } from './useStravaVerbindung'

interface Props {
  settings: AppSettings
  onUpdate: (s: AppSettings) => void
}

export default function Settings({ settings, onUpdate }: Props) {
  const [s, setS] = useState(settings)
  const [saved, setSaved] = useState(false)
  // T-170: saveSettings() can fail on quota-exhaustion — confirmation must reflect the real
  // saved state, not the live widget values (project rule: "Confirmation messages read from
  // saved state, not live widget variables").
  const [settingsSaveErr, setSettingsSaveErr] = useState<string | null>(null)

  const {
    ghToken, setGhToken, ghSyncing, ghMsg, ghErr, handleGhSync, handleSaveToken, handleClearToken, syncSettings,
    injuryBreaks, injuryPending, injStart, setInjStart, injDays, setInjDays, injSeverity, setInjSeverity,
    injNote, setInjNote, injBusy, injErr, injMsg, handleStartInjuryBreak, handleEndInjuryBreak,
  } = useGeraeteSync()
  const {
    authed, syncing, syncMsg, stravaErr, lastSyncTime, online, athleteName, tokenExpiry, cachedCount,
    formatLastSync, handleStravaConnect, handleStravaDisconnect, handleStravaSync,
  } = useStravaVerbindung()

  function update<K extends keyof AppSettings>(key: K, val: AppSettings[K]) {
    setS(prev => ({ ...prev, [key]: val }))
    setSaved(false)
  }

  async function handleSave() {
    if (!saveSettings(s)) {
      setSettingsSaveErr('Speicher voll — Einstellungen konnten nicht gespeichert werden.')
      return
    }
    setSettingsSaveErr(null)
    onUpdate(s)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    try {
      // T-182 Phase B: settings are MERGED into the fresh remote state (mergeSettingsForPush).
      await pushSettings(s)
    } catch { /* sync failure is non-critical */ }
  }

  // Quick VDOT from a recent race result
  const [raceDist,  setRaceDist]  = useState('21.1')
  const [raceTime,  setRaceTime]  = useState('')
  const [raceName,  setRaceName]  = useState('')
  const [calcVdot,  setCalcVdot]  = useState<number | null>(null)
  const [raceErr,   setRaceErr]   = useState<string | null>(null)
  const [vdotApplied, setVdotApplied] = useState<{ from: number; to: number } | null>(null)

  function parseRaceTimeSec(raw: string): number {
    const parts = raw.trim().split(':').map(Number)
    if (parts.some(isNaN)) return 0
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if (parts.length === 2) return parts[0] * 60 + parts[1]
    return 0
  }

  function calcFromRace() {
    setRaceErr(null)
    setCalcVdot(null)
    const distKm = parseFloat(raceDist)
    if (isNaN(distKm) || distKm < 1 || distKm > 100) {
      setRaceErr('Distanz muss zwischen 1 km und 100 km liegen.')
      return
    }
    const timeSec = parseRaceTimeSec(raceTime)
    if (!timeSec || timeSec < 120 || timeSec > 43200) {
      setRaceErr('Zeit muss zwischen 2 Minuten (0:02:00) und 12 Stunden (12:00:00) liegen.')
      return
    }
    try {
      const v = vdotFromRace(distKm * 1000, timeSec)
      if (v > 20 && v < 85) setCalcVdot(Math.round(v * 10) / 10)
      else setRaceErr('Berechneter VDOT außerhalb des gültigen Bereichs (20–85).')
    } catch { setRaceErr('Berechnung fehlgeschlagen — Eingaben prüfen.') }
  }

  function applyCalcVdot() {
    if (!calcVdot) return
    const prev = s.vdot
    const updated = { ...s, vdot: calcVdot }
    setS(updated)
    if (!saveSettings(updated)) {
      // T-170: "Übernahmebuttons" pattern (pwa_patterns.md) — a dedicated action button must
      // not claim success on a failed persist.
      setRaceErr('Speicher voll — VDOT konnte nicht übernommen werden.')
      return
    }
    onUpdate(updated)
    setVdotApplied({ from: prev, to: calcVdot })
    setCalcVdot(null)
    setTimeout(() => setVdotApplied(null), 3000)
  }

  function raceResultLabel(): string {
    const distKm = parseFloat(raceDist)
    const timeSec = parseRaceTimeSec(raceTime)
    const h = Math.floor(timeSec / 3600)
    const m = Math.floor((timeSec % 3600) / 60)
    const sec = timeSec % 60
    const timeFormatted = `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`
    const distLabel = distKm === 21.1 ? 'HM' : distKm === 42.195 ? 'Marathon' : `${distKm} km`
    const prefix = raceName.trim() || distLabel
    return `${prefix} ${timeFormatted}`
  }

  const paces = buildPaceTable(s.vdot)

  return (
    <div className="tab-content">
      {/* Strava section at the top */}
      <div className="section-title">Strava</div>
      {!authed ? (
        <div className="settings-group">
          <p style={{ fontSize: '13px', color: 'var(--text-2)', lineHeight: 1.5 }}>
            Verbinde Strava um Aktivitäten zu synchronisieren und Analysen zu sehen.
          </p>
          <button className="btn-strava" onClick={handleStravaConnect}>
            Mit Strava verbinden
          </button>
          <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '8px', lineHeight: 1.6 }}>
            <div>Redirect URI: <code style={{ fontSize: '10px' }}>{REDIRECT_URI}</code></div>
            <div>Diese Domain muss in deiner <a href="https://www.strava.com/settings/api" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>Strava API App</a> eingetragen sein.</div>
          </div>
          {stravaErr && <div className="error-box">{stravaErr}</div>}
        </div>
      ) : (
        <div className="settings-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '18px' }}>🟠</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '14px' }}>Strava verbunden</div>
              {athleteName && <div style={{ fontSize: '12px', color: 'var(--text-2)' }}>{athleteName}</div>}
            </div>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-2)', lineHeight: 1.8 }}>
            {cachedCount > 0 && <div>📦 {cachedCount} Aktivitäten im Cache</div>}
            {tokenExpiry && <div>🔑 Token gültig bis {tokenExpiry}</div>}
            {lastSyncTime && <div>🔄 Zuletzt gesynct: {formatLastSync(lastSyncTime)}</div>}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              className="btn-primary"
              onClick={handleStravaSync}
              disabled={syncing || !online}
              style={{ flex: 1 }}
            >
              {syncing ? '⏳ Synchronisiere…' : '🔄 Sync'}
            </button>
            <button className="btn-small btn-danger" onClick={handleStravaDisconnect}>
              Trennen
            </button>
          </div>
          {syncMsg  && <div style={{ fontSize: '12px', color: 'var(--green)' }}>{syncMsg}</div>}
          {stravaErr && <div className="error-box">{stravaErr}</div>}
        </div>
      )}

      {/* GitHub Sync section */}
      <div className="section-title">Geräte-Sync (GitHub)</div>
      <div className="settings-group">
        {!hasToken() ? (
          <>
            <p style={{ fontSize: '13px', color: 'var(--text-2)', lineHeight: 1.5 }}>
              Einstellungen und Trainingstausche zwischen iPhone und Mac synchronisieren.
              Fine-grained Token mit Zugriff auf <code>{SYNC_REPO}</code> (Contents: Read and write).
            </p>
            <label className="setting-label">
              GitHub Token
              <input
                type="password"
                className="setting-input"
                value={ghToken}
                placeholder="github_pat_..."
                onChange={e => setGhToken(e.target.value)}
              />
            </label>
            <button className="btn-primary" onClick={handleSaveToken} disabled={!ghToken}>
              Token speichern
            </button>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '18px' }}>🔗</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '14px' }}>Sync aktiv</div>
                <div style={{ fontSize: '12px', color: 'var(--text-2)' }}>Einstellungen & Trainingstausch werden automatisch gespeichert</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button className="btn-primary" onClick={handleGhSync} disabled={ghSyncing} style={{ flex: 1 }}>
                {ghSyncing ? '⏳ Prüfe…' : '🔄 Status prüfen'}
              </button>
              <button className="btn-small btn-danger" onClick={handleClearToken}>Entfernen</button>
            </div>
          </>
        )}
        {ghMsg && <div style={{ fontSize: '12px', color: 'var(--green)' }}>{ghMsg}</div>}
        {ghErr && <div className="error-box">{ghErr}</div>}
      </div>

      {/* T-132: Verletzungspause */}
      <div className="section-title">🩹 Verletzungspause</div>
      <div className="settings-group">
        {(() => {
          const active = activeInjuryBreak(injuryBreaks, new Date())
          if (active) {
            const { end } = effectiveWindow(active)
            return (
              <>
                <p style={{ fontSize: '13px', color: 'var(--text-2)', lineHeight: 1.5 }}>
                  Aktive Pause seit <strong>{active.start}</strong> ({active.severity}, vsl. bis {localISODate(end)}).
                  {active.note && ` ${active.note}`}
                </p>
                <button
                  className="btn-primary"
                  onClick={() => handleEndInjuryBreak(active.id)}
                  disabled={injBusy || !hasToken()}
                >
                  {injBusy ? '⏳ Speichere…' : '✅ Wieder fit (Pause beenden)'}
                </button>
              </>
            )
          }
          return (
            <>
              <label className="setting-label">
                Start
                <input
                  type="date"
                  className="setting-input"
                  value={injStart}
                  onChange={e => setInjStart(e.target.value)}
                />
              </label>
              <label className="setting-label">
                Geschätzte Tage
                <input
                  type="number"
                  className="setting-input"
                  value={injDays}
                  min="1"
                  max="180"
                  onChange={e => setInjDays(parseInt(e.target.value) || 1)}
                />
              </label>
              <label className="setting-label">
                Schwere
                <select
                  className="setting-input"
                  value={injSeverity}
                  onChange={e => setInjSeverity(e.target.value as InjurySeverity)}
                >
                  <option value="minor">Minor</option>
                  <option value="moderate">Moderate</option>
                  <option value="major">Major</option>
                </select>
              </label>
              <label className="setting-label">
                Notiz (optional)
                <input
                  type="text"
                  className="setting-input"
                  value={injNote}
                  onChange={e => setInjNote(e.target.value)}
                />
              </label>
              <button
                className="btn-primary"
                onClick={handleStartInjuryBreak}
                disabled={injBusy || !hasToken()}
              >
                {injBusy ? '⏳ Speichere…' : '🩹 Pause eintragen'}
              </button>
              {!hasToken() && (
                <p style={{ fontSize: '12px', color: 'var(--text-2)' }}>
                  Geräte-Sync-Token oben eintragen, um Pausen vom Handy einzutragen.
                </p>
              )}
            </>
          )
        })()}
        {injuryPending && (
          <div style={{ fontSize: '12px', color: 'var(--text-2)' }}>
            ⏳ Wartet auf Desktop-Sync
          </div>
        )}
        {injMsg && <div style={{ fontSize: '12px', color: 'var(--green)' }}>{injMsg}</div>}
        {injErr && <div className="error-box">{injErr}</div>}
      </div>

      <div className="section-title">Leistung</div>

      <div className="settings-group">
        <label className="setting-label">
          VDOT
          <div className="setting-row">
            <input
              type="number"
              className="setting-input"
              value={s.vdot}
              step="0.1"
              min="30"
              max="85"
              onChange={e => update('vdot', parseFloat(e.target.value))}
            />
            <span className="setting-hint">Easy: {paces.E_high}–{paces.E_low} /km</span>
          </div>
        </label>

        <label className="setting-label">
          Max. Herzfrequenz
          <input
            type="number"
            className="setting-input"
            value={s.maxHr}
            step="1"
            min="150"
            max="220"
            onChange={e => update('maxHr', parseInt(e.target.value))}
          />
        </label>

        <label className="setting-label">
          Ruhepuls
          <input
            type="number"
            className="setting-input"
            value={s.restHr}
            step="1"
            min="30"
            max="80"
            onChange={e => update('restHr', parseInt(e.target.value))}
          />
        </label>
      </div>

      {/* VDOT calculator */}
      <div className="section-title">VDOT aus Rennergebnis</div>
      <div className="vdot-calc">
        <label className="setting-label">
          Rennen (optional)
          <input
            type="text"
            className="setting-input"
            value={raceName}
            placeholder="z.B. HM Wien"
            onChange={e => { setRaceName(e.target.value); setRaceErr(null); setCalcVdot(null) }}
          />
        </label>
        <div className="calc-row">
          <label className="setting-label">
            Distanz (km)
            <input
              type="number"
              className="setting-input small"
              value={raceDist}
              step="0.1"
              min="1"
              max="100"
              onChange={e => { setRaceDist(e.target.value); setRaceErr(null); setCalcVdot(null) }}
            />
          </label>
          <label className="setting-label">
            Zeit (hh:mm:ss)
            <input
              type="text"
              className="setting-input small"
              value={raceTime}
              placeholder="1:29:45"
              onChange={e => { setRaceTime(e.target.value); setRaceErr(null); setCalcVdot(null) }}
            />
          </label>
        </div>
        <button className="btn-secondary" onClick={calcFromRace}>Berechnen</button>
        {raceErr && <div className="error-box">{raceErr}</div>}
        {calcVdot && (
          <div className="calc-result">
            <span>{raceResultLabel()} → VDOT <strong>{calcVdot}</strong> (vorher: {s.vdot})</span>
            <button className="btn-small btn-primary" onClick={applyCalcVdot}>Übernehmen</button>
          </div>
        )}
        {vdotApplied && (
          <div style={{ fontSize: '12px', color: 'var(--green)' }}>
            VDOT aktualisiert: {vdotApplied.from} → {vdotApplied.to}
          </div>
        )}
      </div>

      <div className="section-title">Trainingsumfang</div>
      <div className="settings-group">
        <label className="setting-label">
          Aktuelle Wochenkm
          <input
            type="number"
            className="setting-input"
            value={s.currentWeeklyKm}
            step="5"
            min="20"
            max="150"
            onChange={e => update('currentWeeklyKm', parseFloat(e.target.value))}
          />
        </label>

        <label className="setting-label">
          Läufe pro Woche
          <select
            className="setting-input"
            value={s.runsPerWeek}
            onChange={e => update('runsPerWeek', parseInt(e.target.value))}
          >
            {[3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>

        <label className="setting-label">
          Erfahrung
          <select
            className="setting-input"
            value={s.experience}
            onChange={e => update('experience', e.target.value as AppSettings['experience'])}
          >
            <option value="einsteiger">Einsteiger</option>
            <option value="mittel">Mittel</option>
            <option value="fortgeschritten">Fortgeschritten</option>
          </select>
        </label>
      </div>

      <div className="section-title">Renntermine</div>
      <div className="settings-group">
        <label className="setting-label">
          Rennen 1 — Typ
          <select
            className="setting-input"
            value={s.raceType1}
            onChange={e => update('raceType1', e.target.value as 'hm' | 'marathon')}
          >
            <option value="hm">Halbmarathon</option>
            <option value="marathon">Marathon</option>
          </select>
        </label>

        <label className="setting-label">
          Rennen 1 — Datum
          <input
            type="date"
            className="setting-input"
            value={s.raceDate1}
            onChange={e => update('raceDate1', e.target.value)}
          />
        </label>

        <label className="setting-label">
          Rennen 2 — Typ
          <select
            className="setting-input"
            value={s.raceType2}
            onChange={e => update('raceType2', e.target.value as 'hm' | 'marathon')}
          >
            <option value="marathon">Marathon</option>
            <option value="hm">Halbmarathon</option>
          </select>
        </label>

        <label className="setting-label">
          Rennen 2 — Datum
          <input
            type="date"
            className="setting-input"
            value={s.raceDate2}
            onChange={e => update('raceDate2', e.target.value)}
          />
        </label>

        {/* T-182 Phase B: read-only — the Desktop is the SSoT for whether Event 1 (the prep
            race) is active. Falls back to the local value when the sync `settings` block is
            absent (older sync.json, no Phase A push yet) — see resolvePreRaceEnabled. */}
        <label className="setting-label toggle-label">
          <input
            type="checkbox"
            checked={resolvePreRaceEnabled(s.preRaceEnabled, syncSettings)}
            disabled
          />
          Vorbereitungsrennen (vom Desktop gesteuert)
        </label>
      </div>

      {/* T-244: Abkürzungs-Glossar — dieselbe Quelle wie die ⓘ-Toggles in Analysis.tsx
          (src/data/glossary.json, generiert aus glossary.py). Native <details> statt
          eigenem Toggle-State: kostenlos accessible (Tastatur + Screenreader), Touch-Ziel
          durch <summary>-Padding automatisch groß genug. */}
      <div className="section-title">📖 Begriffe</div>
      <details className="glossary-details">
        <summary>Alle Abkürzungen anzeigen ({Object.keys(GLOSSARY).length})</summary>
        <div className="glossary-list">
          {Object.entries(GLOSSARY).map(([key, entry]) => (
            <div key={key} className="glossary-item">
              <div className="glossary-item-name">{glossaryLabel(key)}</div>
              <div className="glossary-item-short">{entry.short}</div>
            </div>
          ))}
        </div>
      </details>

      <button
        className={`btn-save ${saved ? 'saved' : ''}`}
        onClick={handleSave}
      >
        {saved ? '✅ Gespeichert' : 'Speichern'}
      </button>
      {settingsSaveErr && <div className="error-box">{settingsSaveErr}</div>}
    </div>
  )
}
