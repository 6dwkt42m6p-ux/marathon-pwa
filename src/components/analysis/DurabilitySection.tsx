// Inhalt: Abschnitt "Durability-Trend (Longruns)" — HR-Decoupling + Pace-Fade mit Sparkline, oder Hinweis ohne Longruns; aus Analysis.tsx (T-299).
// Einstieg: DurabilitySection({ durTrend }) — durTrend null = nichts rendern (T-142).
// Regeln: reine Darstellung.

import type { DurabilitySignalTrend } from '../../lib/durability'
import type { AnalysisData } from './useAnalysisData'
import { DurabilitySparkline } from './DurabilitySparkline'

export function DurabilitySection({ durTrend }: { durTrend: AnalysisData['durTrend'] }) {
  if (durTrend && durTrend.nLongruns > 0 && (durTrend.drift || durTrend.fade)) {
  return (
    <>
        <div className="section-title">Durability-Trend (Longruns)</div>
        <div className="activity-card" style={{ padding: '12px' }}>
          {(
            [
              ['HR-Decoupling', durTrend.drift],
              ['Pace-Fade (2. Hälfte)', durTrend.fade],
            ] as Array<[string, DurabilitySignalTrend | null]>
          ).map(([title, sg]) => (
            <div key={title} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: '11px', color: 'var(--text-2)', fontWeight: 600, letterSpacing: '0.04em', marginBottom: 4 }}>{title.toUpperCase()}</div>
              {sg ? (
                <>
                  <div className="trend-badge" style={{ background: `${sg.color}22`, color: sg.color }}>
                    <span>{sg.direction}</span>
                    <span>{sg.label}</span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: 2 }}>
                    Ø zuletzt {sg.recentAvg}% · früher {sg.earlyAvg}% · {sg.slopePerWeek > 0 ? '+' : ''}{sg.slopePerWeek.toFixed(2)} %/Woche
                  </div>
                  <DurabilitySparkline series={sg.series} color={sg.color} />
                </>
              ) : (
                <div style={{ fontSize: '11px', color: 'var(--text-2)' }}>Zu wenige Longruns</div>
              )}
            </div>
          ))}
        </div>
    </>
  )
  }
  if (durTrend && durTrend.nLongruns === 0) {
    return (
      <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: 4, padding: '4px 0' }}>
          Öffne Longruns / Sync für den Durability-Trend (≥75 min oder ≥18 km)
        </div>
    )
  }
  return null
}
