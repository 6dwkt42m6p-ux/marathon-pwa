// Inhalt: Abschnitt "Langzeit-Statistiken (52 Wochen)" — KPI-Kacheln + 12-Wochen-Balken; aus Analysis.tsx (T-299).
// Einstieg: LongtermSection({ weeklyStats, last12Weeks, planWeekMap, maxChart12Km }) — ab 4 Wochen Daten.
// Regeln: reine Darstellung.

import { localISODate } from '../../lib/strava'
import type { AnalysisData } from './useAnalysisData'
import { isoWeek } from './helpers'

export function LongtermSection({ weeklyStats, last12Weeks, planWeekMap, maxChart12Km }: {
  weeklyStats: AnalysisData['weeklyStats']
  last12Weeks: AnalysisData['last12Weeks']
  planWeekMap: Map<string, number>
  maxChart12Km: number
}) {
  if (weeklyStats.length < 4) return null
  const totalKm    = Math.round(weeklyStats.reduce((s, w) => s + w.actualKm, 0))
  const avgKmWeek  = Math.round(totalKm / weeklyStats.length * 10) / 10
  const maxKmWeek  = Math.max(...weeklyStats.map(w => w.actualKm))
  const peakWeek   = weeklyStats.find(w => w.actualKm === maxKmWeek)
  return (
    <>
      <div className="section-title">Langzeit-Statistiken (52 Wochen)</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        <div className="kpi-row" style={{ marginBottom: '10px' }}>
          <div className="kpi-tile">
            <span className="kpi-value">{avgKmWeek}</span>
            <span className="kpi-label">Ø km/Woche</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{maxKmWeek}</span>
            <span className="kpi-label">Max km/Woche</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{totalKm}</span>
            <span className="kpi-label">Gesamt km</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{weeklyStats.length}</span>
            <span className="kpi-label">Aktive Wochen</span>
          </div>
        </div>
        {peakWeek && (
          <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '8px' }}>
            Aktivste Woche: {isoWeek(peakWeek.weekStart)} · {peakWeek.actualKm} km
          </div>
        )}
        {/* Extended 12-week chart */}
        <div className="weekly-chart">
          {last12Weeks.map(week => {
            const key       = localISODate(week.weekStart)
            // T-169 follow-up: same "has plan (maybe 0)" vs "no plan" distinction as the 8-week chart
            const hasPlanW  = planWeekMap.has(key)
            const plannedW  = planWeekMap.get(key) ?? 0
            const planPct   = Math.min(100, (plannedW / maxChart12Km) * 100)
            const actPct    = Math.min(100, (week.actualKm / maxChart12Km) * 100)
            return (
              <div key={key} className="weekly-chart-row">
                <div className="weekly-chart-label">{isoWeek(week.weekStart)}</div>
                <div className="weekly-chart-bars">
                  <div className="chart-bar-planned" style={{ width: `${planPct}%` }} />
                  <div className="chart-bar-actual"  style={{ width: `${actPct}%`  }} />
                </div>
                <div className="weekly-chart-km">
                  <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{week.actualKm}</span>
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
