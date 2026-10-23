// Inhalt: Abschnitt "Stride-Trend" — Strides pro Woche als CSS-Balken; aus Analysis.tsx (T-299).
// Einstieg: StrideSection({ strideTrend }) — rendert erst ab 2 Wochen Daten (T-124).
// Regeln: reine Darstellung; Pace-Format nur vdot.formatPace (T-288).

import { formatPace } from '../../lib/vdot'
import type { AnalysisData } from './useAnalysisData'

export function StrideSection({ strideTrend }: { strideTrend: AnalysisData['strideTrend'] }) {
  if (!(strideTrend && strideTrend.length >= 2)) return null
  return (
    <>
      <div className="section-title">Stride-Trend</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '8px', fontWeight: 600, letterSpacing: '0.04em' }}>STRIDES PRO WOCHE (LETZTE {strideTrend.length} WOCHEN)</div>
        {(() => {
          const maxStrides = Math.max(...strideTrend.map(w => w.strideCount), 1)
          return strideTrend.slice(-8).map((w, i) => {
            const barPct = Math.min(100, (w.strideCount / maxStrides) * 100)
            const label = (() => {
              const d = w.weekStart
              return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`
            })()
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-2)', width: '36px', flexShrink: 0 }}>{label}</div>
                <div style={{ flex: 1, height: '7px', background: 'var(--surface2)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', background: '#3b82f6', borderRadius: '4px', width: `${barPct}%` }} />
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-2)', width: '70px', flexShrink: 0, textAlign: 'right' }}>
                  {w.strideCount}× · {formatPace(w.bestPeakPaceSec)}/km
                </div>
              </div>
            )
          })
        })()}
        <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '6px' }}>
          Strides aus Lauf-Lap-Daten — schnellste Peak-Pace je Woche
        </div>
      </div>
    </>
  )
}
