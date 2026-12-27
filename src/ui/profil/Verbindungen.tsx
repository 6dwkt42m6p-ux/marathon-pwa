// Inhalt: Verletzungspause, Strava und Geräte-Abgleich der neuen Ansicht (T-351).
// Regeln: Zustand und Aktionen in components/useGeraeteSync und useStravaVerbindung (gemeinsam mit der alten Ansicht).

import { useState } from 'react'
import Karte from '../bausteine/Karte'
import Knopf from '../bausteine/Knopf'
import { Eingabe } from './Formular'
import { tag } from './texte'
import type { useGeraeteSync } from '../../components/useGeraeteSync'
import { useStravaVerbindung } from '../../components/useStravaVerbindung'
import { hasToken, SYNC_REPO } from '../../lib/githubSync'
import { activeInjuryBreak, effectiveWindow, type InjurySeverity } from '../../lib/injury'
import { localISODate, REDIRECT_URI } from '../../lib/strava'

type Sync = ReturnType<typeof useGeraeteSync>
const SCHWERE: Record<InjurySeverity, string> = { minor: 'Leicht', moderate: 'Mittel', major: 'Schwer' }

export function Pause({ s }: { s: Sync }) {
  const [offen, setOffen] = useState(false)
  const aktiv = activeInjuryBreak(s.injuryBreaks, new Date())
  const tageOk = Number.isInteger(s.injDays) && s.injDays >= 1 && s.injDays <= 180
  return (
    <div className="mc-einstellung">
      <div className="mc-einstellung-kopf">
        <div>
          <h3>Verletzungspause</h3>
          <div className="mc-m">
            {aktiv ? `Seit ${tag(aktiv.start)}, voraussichtlich bis ${tag(localISODate(effectiveWindow(aktiv).end))} · ${SCHWERE[aktiv.severity] ?? aktiv.severity}${aktiv.note ? ` · ${aktiv.note}` : ''}`
              : 'Keine aktive Pause'}
          </div>
        </div>
        {!aktiv && !offen && <button type="button" className="mc-link" aria-label="Verletzungspause eintragen" onClick={() => setOffen(true)}>Eintragen</button>}
      </div>
      {s.injuryPending && <div role="status" className="mc-m">Ausstehend. Dein Mac übernimmt die Eingabe, sobald er an ist.</div>}
      {aktiv && <Knopf zweit disabled={s.injBusy || !hasToken()} onClick={() => void s.handleEndInjuryBreak(aktiv.id)}>{s.injBusy ? 'Wird gesendet…' : 'Wieder fit, Pause beenden'}</Knopf>}
      {!aktiv && offen && (
        <form className="mc-formular" noValidate onSubmit={x => {
          x.preventDefault()
          if (s.injStart && tageOk) void s.handleStartInjuryBreak().then(() => setOffen(false))
        }}>
          <Eingabe text="Beginn" fehler={s.injStart ? undefined : 'Bitte ein Datum angeben.'}>{a => <input {...a} type="date" value={s.injStart} onChange={x => s.setInjStart(x.target.value)} />}</Eingabe>
          <Eingabe text="Geschätzte Tage" fehler={tageOk ? undefined : 'Erlaubt sind 1 bis 180.'}>
            {a => <input {...a} inputMode="numeric" value={Number.isNaN(s.injDays) ? '' : s.injDays} onChange={x => s.setInjDays(x.target.value.trim() ? Number(x.target.value) : NaN)} />}
          </Eingabe>
          <Eingabe text="Schwere">{a => (
            <select {...a} value={s.injSeverity} onChange={x => s.setInjSeverity(x.target.value as InjurySeverity)}>
              {Object.entries(SCHWERE).map(([w, t]) => <option key={w} value={w}>{t}</option>)}
            </select>
          )}</Eingabe>
          <Eingabe text="Notiz (freiwillig)">{a => <input {...a} value={s.injNote} onChange={x => s.setInjNote(x.target.value)} />}</Eingabe>
          {!hasToken() && <div className="mc-m">Richte zuerst unten den Geräte-Abgleich ein.</div>}
          <div className="mc-knoepfe">
            <Knopf zweit onClick={() => setOffen(false)}>Abbrechen</Knopf>
            <Knopf type="submit" disabled={s.injBusy || !hasToken()}>{s.injBusy ? 'Wird gesendet…' : 'Pause eintragen'}</Knopf>
          </div>
        </form>
      )}
      {s.injMsg && <div role="status" className="mc-m">{s.injMsg}</div>}
      {s.injErr && <div role="alert" className="mc-abgelehnt">{s.injErr}</div>}
    </div>
  )
}

export function Strava() {
  const v = useStravaVerbindung()
  return (
    <Karte titel="Strava">
      {v.authed ? (
        <>
          <div className="mc-m">
            {[v.athleteName ? `Verbunden als ${v.athleteName}` : 'Verbunden', v.cachedCount > 0 && `${v.cachedCount} Aktivitäten auf diesem Gerät`,
              v.lastSyncTime && `zuletzt geladen ${v.formatLastSync(v.lastSyncTime)}`].filter(Boolean).join(' · ')}
          </div>
          <div className="mc-knoepfe">
            <Knopf zweit onClick={v.handleStravaDisconnect}>Trennen</Knopf>
            <Knopf disabled={v.syncing || !v.online} onClick={() => void v.handleStravaSync()}>{v.syncing ? 'Lädt…' : 'Jetzt laden'}</Knopf>
          </div>
        </>
      ) : (
        <>
          <p className="mc-m">Verbinde Strava, damit deine Einheiten hier erscheinen.</p>
          <Knopf onClick={v.handleStravaConnect}>Mit Strava verbinden</Knopf>
          <div className="mc-m">Rücksprungadresse: <code>{REDIRECT_URI}</code>. Sie muss in deiner <a href="https://www.strava.com/settings/api" target="_blank" rel="noreferrer">Strava-API-App</a> eingetragen sein.</div>
        </>
      )}
      {v.syncMsg && <div role="status" className="mc-m">{v.syncMsg}</div>}
      {v.stravaErr && <div role="alert" className="mc-abgelehnt">{v.stravaErr}</div>}
    </Karte>
  )
}

export function Abgleich({ s }: { s: Sync }) {
  return (
    <Karte titel="Geräte-Abgleich">
      {hasToken() ? (
        <>
          <div className="mc-m">Eingerichtet. Änderungen gehen automatisch an deinen Mac.</div>
          <div className="mc-knoepfe">
            <Knopf zweit onClick={s.handleClearToken}>Zugang entfernen</Knopf>
            <Knopf disabled={s.ghSyncing} onClick={() => void s.handleGhSync()}>{s.ghSyncing ? 'Prüft…' : 'Jetzt abgleichen'}</Knopf>
          </div>
        </>
      ) : (
        <form className="mc-formular" onSubmit={x => { x.preventDefault(); s.handleSaveToken() }}>
          <Eingabe text="GitHub-Token" hinweis={`Fine-grained Token für ${SYNC_REPO} mit „Contents: Read and write“.`}>
            {a => <input {...a} type="password" autoComplete="off" value={s.ghToken} placeholder="github_pat_…" onChange={x => s.setGhToken(x.target.value)} />}
          </Eingabe>
          <Knopf type="submit" disabled={!s.ghToken}>Zugang speichern</Knopf>
        </form>
      )}
      {s.ghMsg && <div role="status" className="mc-m">{s.ghMsg}</div>}
      {s.ghErr && <div role="alert" className="mc-abgelehnt">{s.ghErr}</div>}
    </Karte>
  )
}
