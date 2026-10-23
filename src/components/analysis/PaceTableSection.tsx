// Inhalt: Abschnitt "Pace & HF-Trend (letzte Wochen)" — Wochentabelle km/Läufe/Ø Pace/Ø HF; aus Analysis.tsx (T-299).
// Einstieg: PaceTableSection({ weeklyStats, planWeekMap }) — ab 4 Wochen mit Läufen.
// Regeln: reine Darstellung; Pace-Format nur vdot.formatPace (T-288).

import { localISODate } from '../../lib/strava'
import { formatPace } from '../../lib/vdot'
import type { AnalysisData } from './useAnalysisData'
import { isoWeek } from './helpers'

export function PaceTableSection({ weeklyStats, planWeekMap }: {
  weeklyStats: AnalysisData['weeklyStats']
  planWeekMap: Map<string, number>
}) {
  if (weeklyStats.length < 4) return null
  const trendRows = weeklyStats.filter(w => w.runs > 0).slice(-12)
  if (trendRows.length < 4) return null
  return (
    <>
      <div className="section-title">Pace &amp; HF-Trend (letzte Wochen)</div>
      <div className="activity-card" style={{ padding: '12px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
          <thead>
            <tr style={{ color: 'var(--text-2)' }}>
              <th style={{ textAlign: 'left',  padding: '3px 4px', fontWeight: 600 }}>Woche</th>
              <th style={{ textAlign: 'right', padding: '3px 4px', fontWeight: 600 }}>km</th>
              <th style={{ textAlign: 'right', padding: '3px 4px', fontWeight: 600 }}>Läufe</th>
              <th style={{ textAlign: 'right', padding: '3px 4px', fontWeight: 600 }}>Ø Pace</th>
              <th style={{ textAlign: 'right', padding: '3px 4px', fontWeight: 600 }}>Ø HF</th>
            </tr>
          </thead>
          <tbody>
            {trendRows.map(w => {
              const key = localISODate(w.weekStart)
              const isCurrent = planWeekMap.has(key)
              return (
                <tr key={key} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '4px', color: isCurrent ? 'var(--accent)' : 'var(--text-2)', fontWeight: isCurrent ? 700 : 400 }}>{isoWeek(w.weekStart)}</td>
                  <td style={{ padding: '4px', textAlign: 'right', fontWeight: 600 }}>{w.actualKm}</td>
                  <td style={{ padding: '4px', textAlign: 'right', color: 'var(--text-2)' }}>{w.runs}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{w.avgPaceSec ? formatPace(w.avgPaceSec) : '—'}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{w.avgHr ? Math.round(w.avgHr) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
