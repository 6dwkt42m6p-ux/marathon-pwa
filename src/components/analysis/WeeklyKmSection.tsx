// Inhalt: Abschnitt "Wöchentliche km (letzte 8 Wochen)" — geplant vs. gelaufen als CSS-Balken; aus Analysis.tsx (T-299).
// Einstieg: WeeklyKmSection({ last8Weeks, planWeekMap, maxChartKm }).
// Regeln: reine Darstellung; planWeekMap nur aus synced Plan (T-169).

import { localISODate } from '../../lib/strava'
import type { AnalysisData } from './useAnalysisData'
import { isoWeek } from './helpers'

export function WeeklyKmSection({ last8Weeks, planWeekMap, maxChartKm }: {
  last8Weeks: AnalysisData['last8Weeks']
  planWeekMap: Map<string, number>
  maxChartKm: number
}) {
  if (last8Weeks.length === 0) return null
  return (
    <>
      <div className="section-title">Wöchentliche km (letzte 8 Wochen)</div>

      <div className="activity-card" style={{ padding: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-2)', marginBottom: '8px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ display: 'inline-block', width: '10px', height: '6px', background: 'var(--border)', borderRadius: '3px' }} />
            Geplant
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ display: 'inline-block', width: '10px', height: '6px', background: 'var(--accent)', borderRadius: '3px' }} />
            Gelaufen
          </span>
        </div>
        <div className="weekly-chart">
          {last8Weeks.map(week => {
            const key        = localISODate(week.weekStart)
            // T-169 follow-up: distinguish "week has a synced plan value of 0" (real
            // rest/injury/vacation week) from "no plan data for this week" — .has()
            // not the fallback value, otherwise a real 0-km plan week shows "—".
            const hasPlanW   = planWeekMap.has(key)
            const plannedW   = planWeekMap.get(key) ?? 0
            const actualW    = week.actualKm
            const planBarPct  = Math.min(100, (plannedW / maxChartKm) * 100)
            const actBarPct   = Math.min(100, (actualW  / maxChartKm) * 100)
            return (
              <div key={key} className="weekly-chart-row">
                <div className="weekly-chart-label">{isoWeek(week.weekStart)}</div>
                <div className="weekly-chart-bars">
                  <div className="chart-bar-planned" style={{ width: `${planBarPct}%` }} />
                  <div className="chart-bar-actual"  style={{ width: `${actBarPct}%`  }} />
                </div>
                <div className="weekly-chart-km">
                  <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{actualW}</span>
                  <span style={{ color: 'var(--text-2)' }}>/{hasPlanW ? plannedW : '—'}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
