// Inhalt: Abschnitt "Trainingsform (TSB)" inkl. Verletzungsrisiko-Block (ACWR + CTL-Ramp); aus Analysis.tsx (T-299).
// Einstieg: FormSection({ tsbData, injury, openHelp, onToggleHelp }) — Glossar-ⓘ-Zustand liegt in Analysis.
// Regeln: kein eigener State; rendert nichts ohne tsbData (T-144, T-244).

import { tsbStufe } from '../../lib/planAnsicht'
import { helpText } from '../../lib/glossary'
import type { AnalysisData } from './useAnalysisData'
import { HelpToggle } from './HelpToggle'

export function FormSection({ tsbData, injury, openHelp, onToggleHelp }: {
  tsbData: AnalysisData['tsbData']
  injury: AnalysisData['injury']
  openHelp: Set<string>
  onToggleHelp: (key: string) => void
}) {
  if (!tsbData) return null
  const { atl, ctl, tsb } = tsbData
  let tsbColor: string
  let tsbLabel: string
  let tsbIcon: string
  const stufe = tsbStufe(tsb)
  if      (stufe === 'ueberlastet') { tsbColor = '#e53935'; tsbLabel = 'Überbelastung';  tsbIcon = '🔴' }
  else if (stufe === 'aufbau')      { tsbColor = '#FFC107'; tsbLabel = 'Aufbau';         tsbIcon = '🟡' }
  else if (stufe === 'fit')         { tsbColor = '#4CAF50'; tsbLabel = 'Fit';            tsbIcon = '🟢' }
  else                              { tsbColor = '#3b82f6'; tsbLabel = 'Sehr frisch';      tsbIcon = '🏁' }
  return (
    <>
      <div className="section-title">Trainingsform (TSB)</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        <div className="kpi-row" style={{ marginBottom: '10px' }}>
          <div className="kpi-tile">
            <span className="kpi-value" style={{ color: tsbColor }}>{tsb > 0 ? '+' : ''}{tsb}</span>
            <span className="kpi-label">TSB</span>
            <HelpToggle glossaryKey="TSB" variant="tile" open={openHelp.has('TSB')} onToggle={() => onToggleHelp('TSB')} />
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{ctl}</span>
            <span className="kpi-label">CTL (42d)</span>
            <HelpToggle glossaryKey="CTL" variant="tile" open={openHelp.has('CTL')} onToggle={() => onToggleHelp('CTL')} />
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{atl}</span>
            <span className="kpi-label">ATL (7d)</span>
            <HelpToggle glossaryKey="ATL" variant="tile" open={openHelp.has('ATL')} onToggle={() => onToggleHelp('ATL')} />
          </div>
        </div>
        {(['TSB', 'CTL', 'ATL'] as const).filter(k => openHelp.has(k)).map(k => (
          <div key={k} className="kpi-help">{helpText(k)}</div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '18px' }}>{tsbIcon}</span>
          <div>
            <span style={{ fontSize: '14px', fontWeight: 700, color: tsbColor }}>{tsbLabel}</span>
            <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '2px' }}>
              TSB = CTL − ATL · positiv = frisch, negativ = ermüdet
            </div>
          </div>
        </div>
        {/* TSB scale bar */}
        <div style={{ marginTop: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-2)', marginBottom: '3px' }}>
            <span>−50</span>
            <span>−30</span>
            <span>0</span>
            <span>+20</span>
            <span>+50</span>
          </div>
          <div style={{ height: '6px', background: 'var(--surface2)', borderRadius: '3px', position: 'relative', overflow: 'visible' }}>
            {/* Colored segments */}
            <div style={{ position: 'absolute', left: '0%',   width: '20%', height: '100%', background: '#e5393533', borderRadius: '3px 0 0 3px' }} />
            <div style={{ position: 'absolute', left: '20%',  width: '30%', height: '100%', background: '#FFC10733' }} />
            <div style={{ position: 'absolute', left: '50%',  width: '20%', height: '100%', background: '#4CAF5033' }} />
            <div style={{ position: 'absolute', left: '70%',  width: '30%', height: '100%', background: '#3b82f633', borderRadius: '0 3px 3px 0' }} />
            {/* Marker */}
            <div style={{
              position: 'absolute',
              left: `${Math.min(100, Math.max(0, ((tsb + 50) / 100) * 100))}%`,
              top: '-3px',
              width: '4px',
              height: '12px',
              background: tsbColor,
              borderRadius: '2px',
              transform: 'translateX(-50%)',
            }} />
          </div>
        </div>
        {/* T-144: Verletzungsrisiko-Block (ACWR + CTL-Ramp) */}
        {injury && injury.enoughData && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border, #ffffff22)' }}>
            <div style={{ fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 2 }}>
              {injury.riskEmoji} Verletzungsrisiko
              <HelpToggle glossaryKey="ACWR" open={openHelp.has('ACWR')} onToggle={() => onToggleHelp('ACWR')} />
            </div>
            <div style={{ fontSize: '12px', color: injury.acwrColor, marginTop: 2 }}>{injury.acwrLabel}</div>
            {injury.rampLabel && (
              <div style={{ fontSize: '11px', color: injury.rampColor, marginTop: 2 }}>{injury.rampLabel}</div>
            )}
            {openHelp.has('ACWR') && (
              <div className="kpi-help">{helpText('ACWR')}</div>
            )}
          </div>
        )}
        {injury && !injury.enoughData && (
          <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: 8 }}>
            🩹 Verletzungsrisiko-Insight ab ~4 Wochen Trainingshistorie.
          </div>
        )}
      </div>
    </>
  )
}
