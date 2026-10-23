// Inhalt: Abschnitt "Diese Woche" (km gelaufen/geplant, Fortschrittsbalken, Cross-Sport-Zeile); aus Analysis.tsx (T-299).
// Einstieg: WeekSection(props) — reine Darstellung, alle Werte kommen aus useAnalysisData.
// Regeln: kein State, keine Berechnung (Plan-Status/Fortschritt liefert der Hook, T-169).

import type { AnalysisData } from './useAnalysisData'

export function WeekSection({ weekStats, actualKmThisWeek, plannedKm, hasPlan, hasPlannedKm, progressPct, progressColor, hasSyncedWeek, currentPhase, currentWeekNr, totalWeeks }: {
  weekStats: AnalysisData['weekStats']
  actualKmThisWeek: number
  plannedKm: number | null
  hasPlan: boolean
  hasPlannedKm: boolean
  progressPct: number
  progressColor: string | undefined
  hasSyncedWeek: boolean
  currentPhase: string
  currentWeekNr: number
  totalWeeks: number | null
}) {
  return (
    <>
      <div className="section-title">Diese Woche</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        <div className="kpi-row" style={{ marginBottom: '10px' }}>
          <div className="kpi-tile">
            <span className="kpi-value" style={{ color: progressColor }}>{actualKmThisWeek}</span>
            <span className="kpi-label">km gelaufen</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{hasPlan ? plannedKm : '—'}</span>
            <span className="kpi-label">km geplant</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{weekStats.run.count}</span>
            <span className="kpi-label">Einheiten</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{weekStats.run.elevationM}</span>
            <span className="kpi-label">m Höhe</span>
          </div>
        </div>
        {hasPlannedKm ? (
          <>
            <div style={{ fontSize: '12px', color: 'var(--text-2)', marginBottom: '4px' }}>
              {actualKmThisWeek} km von {plannedKm} km ({Math.round(progressPct)}%)
            </div>
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ width: `${progressPct}%`, background: progressColor }}
              />
            </div>
          </>
        ) : hasPlan ? (
          // plannedKm === 0: a real plan decision (injury break / vacation week, T-131),
          // not a missing sync — show the phase so the user knows WHY 0, no progress bar
          // (0 von 0 km has no meaningful percentage).
          <div style={{ fontSize: '12px', color: 'var(--text-2)', marginBottom: '4px' }}>
            {currentPhase ? `${currentPhase} — laut Plan 0 km diese Woche.` : 'Laut Plan 0 km diese Woche.'}
          </div>
        ) : (
          <div style={{ fontSize: '12px', color: 'var(--text-2)', marginBottom: '4px' }}>
            Kein Wochen-Soll — öffne die App am Desktop, um deinen Trainingsplan zu synchronisieren.
          </div>
        )}
        {/* Cross-sport row */}
        {(weekStats.ride.count > 0 || weekStats.hike.count > 0 || weekStats.swim.count > 0) && (
          <div style={{ display: 'flex', gap: '14px', marginTop: '8px', flexWrap: 'wrap', fontSize: '12px', color: 'var(--text-2)' }}>
            {weekStats.ride.count > 0 && (
              <span>🚴 <strong style={{ color: '#17a2b8' }}>{weekStats.ride.km} km</strong> · {Math.round(weekStats.ride.durationSec / 3600 * 10) / 10} h</span>
            )}
            {weekStats.hike.count > 0 && (
              <span>🥾 <strong style={{ color: '#28a745' }}>{weekStats.hike.km} km</strong> · ↑ {weekStats.hike.elevationM} m</span>
            )}
            {weekStats.swim.count > 0 && (
              <span>🏊 <strong style={{ color: '#00B4D8' }}>{weekStats.swim.km} km</strong></span>
            )}
          </div>
        )}
        {hasSyncedWeek && (
          <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '6px' }}>
            {currentPhase} · Woche {currentWeekNr}/{totalWeeks}
          </div>
        )}
      </div>
    </>
  )
}
