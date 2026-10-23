// Inhalt: Abschnitt "VDOT-Adherence (Soll/Ist)" — Qualitätseinheiten vs. Ziel-Pace; aus Analysis.tsx (T-299).
// Einstieg: AdherenceSection({ adherence }) — rendert nur mit Adherence-Ergebnis (T-124).
// Regeln: reine Darstellung.

import type { AdherenceSession } from '../../lib/analytics'
import type { AnalysisData } from './useAnalysisData'

export function AdherenceSection({ adherence }: { adherence: AnalysisData['adherence'] }) {
  if (!adherence) return null
  return (
    <>
      <div className="section-title">VDOT-Adherence (Soll/Ist)</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '6px', fontWeight: 600, letterSpacing: '0.04em' }}>QUALITÄTSEINHEITEN VS. ZIEL-PACE</div>
        <div style={{ display: 'flex', gap: '12px', marginBottom: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px' }}>T-Pace Soll: <strong>{adherence.tPaceFmt}</strong></span>
          <span style={{ fontSize: '12px' }}>I-Pace Soll: <strong>{adherence.iPaceFmt}</strong></span>
        </div>
        <div style={{
          fontSize: '13px', fontWeight: 700, marginBottom: '6px',
          color: adherence.status === 'beating' ? '#4CAF50' : adherence.status === 'missing' ? '#e53935' : '#FFC107',
        }}>
          {adherence.status === 'beating' ? '⚡ Paces konstant schneller als Ziel' : adherence.status === 'missing' ? '⚠️ Paces konstant langsamer als Ziel' : '✅ Paces im Zielbereich'}
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-2)', marginBottom: '8px' }}>{adherence.reason}</div>
        {adherence.suggestedVdot && (
          <div style={{ fontSize: '12px', padding: '6px 8px', background: 'var(--surface2)', borderRadius: '6px', marginBottom: '8px' }}>
            Empfohlener VDOT: <strong>{adherence.suggestedVdot}</strong> (aktuell: {adherence.currentVdot})
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {(adherence.sessions as AdherenceSession[]).slice(0, 5).map((s, i) => (
            <div key={i} style={{ fontSize: '11px', display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderTop: '1px solid var(--border)' }}>
              <span style={{ color: 'var(--text-2)' }}>{s.date} {s.name.slice(0, 20)}</span>
              <span style={{ color: 'var(--text-2)' }}>{s.targetZone}: {s.targetPaceFmt}</span>
              <span style={{ fontWeight: 600 }}>{s.actualPaceFmt}</span>
              <span style={{ color: s.deltaSec < -5 ? '#4CAF50' : s.deltaSec > 8 ? '#e53935' : 'var(--text-2)', fontSize: '10px' }}>
                {s.deltaSec > 0 ? '+' : ''}{Math.round(s.deltaSec)}s
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
