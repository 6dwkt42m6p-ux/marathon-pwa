// Inhalt: Abschnitt "Stagnations-Frühwarnung" — Ursachenliste + Empfehlung; aus Analysis.tsx (T-299).
// Einstieg: StagnationSection({ stagnation }) — rendert nur bei stagnation.stagnating (T-124).
// Regeln: reine Darstellung.

import type { AnalysisData } from './useAnalysisData'

export function StagnationSection({ stagnation }: { stagnation: AnalysisData['stagnation'] }) {
  if (!stagnation?.stagnating) return null
  return (
    <>
      <div className="section-title">Stagnations-Frühwarnung</div>
      <div className="activity-card" style={{ padding: '12px', borderLeft: `3px solid ${stagnation.color}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
          <span style={{ fontSize: '16px' }}>{stagnation.color === '#dc3545' ? '🔴' : '🟡'}</span>
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: stagnation.color }}>{stagnation.primaryCause}</div>
            <div style={{ fontSize: '11px', color: 'var(--text-2)' }}>VDOT-Delta: {stagnation.trendDelta > 0 ? '+' : ''}{stagnation.trendDelta} (Ziel ≥ +0.3)</div>
          </div>
        </div>
        {stagnation.causes.map((c, i) => (
          <div key={i} style={{ fontSize: '12px', color: 'var(--text-2)', marginBottom: '4px', paddingLeft: '8px', borderLeft: `2px solid ${c.severity === 'error' ? '#dc3545' : '#e6a817'}` }}>
            <strong style={{ color: c.severity === 'error' ? '#dc3545' : '#e6a817' }}>{c.label}:</strong> {c.detail}
          </div>
        ))}
        {stagnation.recommendation && (
          <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '8px', padding: '6px 8px', background: 'var(--surface2)', borderRadius: '6px' }}>
            {stagnation.recommendation}
          </div>
        )}
      </div>
    </>
  )
}
