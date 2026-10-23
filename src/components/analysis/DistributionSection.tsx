// Inhalt: Abschnitt "Trainingsverteilung (52 Wochen)" — km/h je Sportart als CSS-Balken; aus Analysis.tsx (T-299).
// Einstieg: DistributionSection({ sportWeekly }) — rendert nichts bei 0 km gesamt.
// Regeln: reine Darstellung.

import type { AnalysisData } from './useAnalysisData'

export function DistributionSection({ sportWeekly }: { sportWeekly: AnalysisData['sportWeekly'] }) {
  if (sportWeekly.length === 0) return null
  const runKmTotal  = Math.round(sportWeekly.reduce((s, w) => s + w.runKm,  0))
  const rideKmTotal = Math.round(sportWeekly.reduce((s, w) => s + w.rideKm, 0))
  const hikeKmTotal = Math.round(sportWeekly.reduce((s, w) => s + w.hikeKm, 0))
  const runH  = Math.round(sportWeekly.reduce((s, w) => s + w.runH,  0) * 10) / 10
  const rideH = Math.round(sportWeekly.reduce((s, w) => s + w.rideH, 0) * 10) / 10
  const hikeH = Math.round(sportWeekly.reduce((s, w) => s + w.hikeH, 0) * 10) / 10
  const totalKm = runKmTotal + rideKmTotal + hikeKmTotal
  if (totalKm === 0) return null
  const sports = [
    { icon: '🏃', label: 'Laufen',    km: runKmTotal,  h: runH,  color: 'var(--accent)' },
    { icon: '🚴', label: 'Radfahren', km: rideKmTotal, h: rideH, color: '#17a2b8' },
    { icon: '🥾', label: 'Wandern',   km: hikeKmTotal, h: hikeH, color: '#28a745' },
  ].filter(s => s.km > 0)
  return (
    <>
      <div className="section-title">Trainingsverteilung (52 Wochen)</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        {sports.map(sport => (
          <div key={sport.label} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <span style={{ fontSize: '18px', width: '26px' }}>{sport.icon}</span>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '3px' }}>
                <span style={{ fontWeight: 600 }}>{sport.label}</span>
                <span style={{ color: 'var(--text-2)' }}>{sport.km} km · {sport.h} h</span>
              </div>
              <div style={{ height: '6px', background: 'var(--surface2)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ height: '100%', background: sport.color, borderRadius: '3px', width: `${Math.min(100, sport.km / totalKm * 100)}%` }} />
              </div>
            </div>
            <span style={{ fontSize: '11px', color: 'var(--text-2)', minWidth: '34px', textAlign: 'right' }}>
              {Math.round(sport.km / totalKm * 100)}%
            </span>
          </div>
        ))}
      </div>
    </>
  )
}
