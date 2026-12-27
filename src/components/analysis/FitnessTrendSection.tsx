// Inhalt: Abschnitt "Leistungstrend" — VDOT-Trend, aerobe Effizienz (EF) und Easy-HF-Trend; aus Analysis.tsx (T-299).
// Einstieg: FitnessTrendSection({ trend, efTrend }) — erscheint, wenn VDOT- ODER EF-Trend existiert (T-120).
// Regeln: reine Darstellung; MIN_TREND_EFFORT_RUNS kommt aus lib/strava (T-194).

import { MIN_TREND_EFFORT_RUNS } from '../../lib/strava'
import type { AnalysisData } from './useAnalysisData'

export function FitnessTrendSection({ trend, efTrend }: {
  trend: AnalysisData['trend']
  efTrend: AnalysisData['efTrend']
}) {
  if (!(trend || efTrend)) return null
  return (
    <>
      <div className="section-title">Leistungstrend</div>

      {/* VDOT trend — only shown when effort runs are available */}
      {trend && (!trend.insufficientEffortRuns ? (
        <div className="activity-card" style={{ padding: '12px' }}>
          {/* T-194: Überschrift war "VDOT AUS TEMPOLÄUFEN" — irreführend, das
              65-%-HRR-Gate lässt auch zügige Dauerläufe passieren (am Realdatensatz
              10 von 14 Läufen). */}
          <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '4px', fontWeight: 600, letterSpacing: '0.04em' }}>VDOT-TREND (8 WOCHEN)</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="trend-badge" style={{ background: `${trend.color}22`, color: trend.color }}>
              <span>{trend.direction}</span>
              <span>{trend.label}</span>
            </div>
          </div>
          {/* T-194: KEINE absoluten VDOT-Zahlen mehr. "Aktuell: 43.0" stand hier
              direkt neben dem Hero-VDOT (45.6) und las sich als Widerspruch,
              obwohl es ein anderer Schätzer über ein anderes Fenster ist.
              Stattdessen die Stichprobengröße als Vertrauensangabe. */}
          <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '8px' }}>
            {trend.nEarly + trend.nRecent} Effort-Läufe ({trend.nEarly} → {trend.nRecent}), Median je 4-Wochen-Hälfte
          </div>
          {trend.fromTraining && (
            <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '4px' }}>
              Aus Trainingsläufen — genauer nach Wettkampf- oder Tempoeinheiten
            </div>
          )}
        </div>
      ) : (
        <div className="activity-card" style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text-2)' }}>
          VDOT-Trend braucht mindestens {MIN_TREND_EFFORT_RUNS} Effort-Läufe in jeder der beiden
          4-Wochen-Hälften — darunter zeigt er die Zusammensetzung der Stichprobe statt der Form.
        </div>
      ))}

      {/* Efficiency Factor — PRIMARY aerobic efficiency signal (T-120, analog Desktop Tab 4) */}
      {efTrend && (
        <div className="activity-card" style={{ padding: '12px', marginTop: '6px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '4px', fontWeight: 600, letterSpacing: '0.04em' }}>AEROBE EFFIZIENZ (EF)</div>
          {efTrend.noHrData ? (
            <div style={{ fontSize: '12px', color: 'var(--text-2)' }}>{efTrend.label}</div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div className="trend-badge" style={{ background: `${efTrend.color}22`, color: efTrend.color }}>
                  <span>{efTrend.direction}</span>
                  <span>{efTrend.label}</span>
                </div>
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-2)', marginTop: '8px', display: 'flex', gap: '16px' }}>
                <span>Früher: EF {efTrend.earlyEf?.toFixed(3)}</span>
                <span>Aktuell: EF {efTrend.recentEf?.toFixed(3)}</span>
                <span style={{ color: efTrend.color }}>Δ {efTrend.deltaPct == null ? '—' : `${efTrend.deltaPct > 0 ? '+' : ''}${efTrend.deltaPct.toFixed(1)}%`}</span>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '4px' }}>
                EF = Geschwindigkeit / Puls — steigend = aerobe Adaptation (Friel)
              </div>
            </>
          )}
        </div>
      )}

      {/* Easy-run HR trend — SECONDARY aerobic efficiency signal (Basis phase) */}
      {trend?.easyHrTrend && (() => {
        const hr = trend!.easyHrTrend!
        return (
          <div className="activity-card" style={{ padding: '12px', marginTop: '6px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '4px', fontWeight: 600, letterSpacing: '0.04em' }}>EASY-HF-TREND (SEKUNDÄR)</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div className="trend-badge" style={{ background: `${hr.color}22`, color: hr.color }}>
                <span>{hr.direction}</span>
                <span>{hr.label}</span>
              </div>
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-2)', marginTop: '8px', display: 'flex', gap: '16px' }}>
              <span>Früher: Ø {hr.earlyAvgHr} bpm</span>
              <span>Aktuell: Ø {hr.recentAvgHr} bpm</span>
              <span style={{ color: hr.color }}>Δ {hr.deltaBpm > 0 ? '+' : ''}{hr.deltaBpm} bpm</span>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '4px' }}>
              Niedrigerer Puls bei gleicher Easy-Pace = aerobe Adaptation
            </div>
          </div>
        )
      })()}
    </>
  )
}
