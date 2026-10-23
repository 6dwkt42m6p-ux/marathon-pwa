// Inhalt: Abschnitt "80/20 Intensitätsverteilung (12 Wochen)" — Zonenbalken Easy/Grau/Qualität + Warnung; aus Analysis.tsx (T-299).
// Einstieg: IntensitySection({ intDist }) — rendert nur bei intDist.hasData (T-124).
// Regeln: reine Darstellung.

import type { AnalysisData } from './useAnalysisData'

export function IntensitySection({ intDist }: { intDist: AnalysisData['intDist'] }) {
  if (!intDist?.hasData) return null
  return (
    <>
      <div className="section-title">80/20 Intensitätsverteilung (12 Wochen)</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '8px', fontWeight: 600, letterSpacing: '0.04em' }}>ZONENVERTEILUNG</div>
        {/* Zone bars */}
        {(
          [
            { label: 'Easy', pct: intDist.totals.easyPct,    min: intDist.totals.easyMin,    color: '#4CAF50', target: '≥80%' },
            { label: 'Grau',    pct: intDist.totals.greyPct,    min: intDist.totals.greyMin,    color: '#FFC107', target: '<15%' },
            { label: 'Qualität', pct: intDist.totals.qualityPct, min: intDist.totals.qualityMin, color: '#e53935', target: '~20%' },
          ] as { label: string; pct: number; min: number; color: string; target: string }[]
        ).map(z => (
          <div key={z.label} style={{ marginBottom: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '3px' }}>
              <span style={{ fontWeight: 600 }}>{z.label}</span>
              <span style={{ color: 'var(--text-2)' }}>{z.pct.toFixed(0)}% · {Math.round(z.min)} min · Ziel {z.target}</span>
            </div>
            <div style={{ height: '7px', background: 'var(--surface2)', borderRadius: '4px', overflow: 'hidden' }}>
              <div style={{ height: '100%', background: z.color, borderRadius: '4px', width: `${Math.min(100, z.pct)}%` }} />
            </div>
          </div>
        ))}
        {intDist.warning && (
          <div style={{ fontSize: '12px', color: '#e6a817', marginTop: '6px', padding: '6px 8px', background: '#e6a81711', borderRadius: '6px' }}>
            {intDist.warning}
          </div>
        )}
        <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '6px' }}>
          {intDist.totalCount > 0
            ? `${intDist.histCount} von ${intDist.totalCount} Läufen sekundengenau (Desktop), Rest per Ø-HF — nur Aktivitäten mit HF-Sensor einbezogen`
            : 'Aus Ø-HF-Klassifikation — nur Aktivitäten mit HF-Sensor einbezogen'}
        </div>
      </div>
    </>
  )
}
