// Inhalt: Abschnitt "Wandern & Trekking (52 Wochen)" — Anzahl, km und Höhenmeter; aus Analysis.tsx (T-299).
// Einstieg: HikeSection({ allActs }) — filtert Wanderungen selbst, rendert nichts ohne.
// Regeln: reine Darstellung.

import type { AnalysisData } from './useAnalysisData'

export function HikeSection({ allActs }: { allActs: AnalysisData['allActs'] }) {
  
  const hikeActs = allActs.filter(a => a.actType === 'hike')
  if (hikeActs.length === 0) return null
  const hikeKmTotal  = Math.round(hikeActs.reduce((s, a) => s + a.distanceKm, 0))
  const hikeElevTotal = Math.round(hikeActs.reduce((s, a) => s + a.elevationM, 0))
  return (
    <>
      <div className="section-title">🥾 Wandern &amp; Trekking (52 Wochen)</div>
      <div className="activity-card" style={{ padding: '12px' }}>
        <div className="kpi-row">
          <div className="kpi-tile">
            <span className="kpi-value">{hikeActs.length}</span>
            <span className="kpi-label">Wanderungen</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{hikeKmTotal}</span>
            <span className="kpi-label">km gesamt</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-value">{hikeElevTotal}</span>
            <span className="kpi-label">m Höhe gesamt</span>
          </div>
        </div>
        <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '8px' }}>
          💡 Wandern zählt als aerobe Zusatzbelastung — Höhenmeter stärken die kardiale Grundlage.
        </div>
      </div>
    </>
  )
}
