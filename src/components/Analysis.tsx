// Inhalt: Analyse-Tab — Strava-Daten, CSS-Charts und Coach-Auswertung.
// Einstieg: default export Analysis (UI-State + Zusammensetzung der Abschnitte).
// Abschnitte (Render-Reihenfolge): Diese Woche · Trainingsform (TSB) + Verletzungsrisiko
//   · Fitnesstrend (VDOT/EF/Easy-HF) · Durability · 80/20 · Stagnation · Adherence
//   · Stride-Trend · Coach-Auswertung · Woechentliche Km · Langzeit-Statistik
//   · Trainingsverteilung · Pace/HF-Tabelle · Wandern.
// Pace-Format: nur vdot.formatPace (T-288).
// Regeln: nur Komposition — Daten in analysis/useAnalysisData, je Abschnitt eine Komponente in
//   analysis/*Section.tsx mit expliziten Props (T-299); Rechenlogik in lib/; kein Plotly.

import { useState } from 'react'
import type { SyncedThreshold } from '../lib/strava'
import type { AppSettings } from '../lib/storage'
import { useAnalysisData } from './analysis/useAnalysisData'
import { WeekSection } from './analysis/WeekSection'
import { FormSection } from './analysis/FormSection'
import { FitnessTrendSection } from './analysis/FitnessTrendSection'
import { DurabilitySection } from './analysis/DurabilitySection'
import { IntensitySection } from './analysis/IntensitySection'
import { StagnationSection } from './analysis/StagnationSection'
import { AnalyticsStatusHint } from './analysis/AnalyticsStatusHint'
import { AdherenceSection } from './analysis/AdherenceSection'
import { StrideSection } from './analysis/StrideSection'
import { CoachSection, type DetailRahmen } from './analysis/CoachSection'
import { WeeklyKmSection } from './analysis/WeeklyKmSection'
import { LongtermSection } from './analysis/LongtermSection'
import { DistributionSection } from './analysis/DistributionSection'
import { PaceTableSection } from './analysis/PaceTableSection'
import { HikeSection } from './analysis/HikeSection'

interface Props {
  settings: AppSettings
  onGoToSettings: () => void
  // T-123: canonical VDOT from App — desktop sync wins, settings.vdot is offline fallback
  effectiveVdot: number
  // T-125: FTP from Desktop sync.json plan — null when not yet synced or not set
  syncedFtp?: number | null
  // T-138: Threshold from Desktop sync.json plan — null when not yet synced or not set
  syncedThreshold?: SyncedThreshold | null
  // T-124: work-interval splits per quality session (workout_type==3) for adherence check.
  // Map of activityId(string) → list of interval-lap paces (sec/km).
  // Null = no quality sessions found in cache yet.
  workSplits?: Record<string, number[]> | null
  // T-124: stride data by activity id, for stride trend.
  strideDataById?: Record<string, { strideCount: number; strides: { peakPaceSec: number }[]; avgPeakPaceSec?: number }> | null
  // T-346, neue Ansicht: nur ein Teil (ohne Angabe alles), offene Einheit aus der Adresse, Detail in eigenem Rahmen.
  teil?: 'einheiten' | 'form'
  offenId?: number | null
  onOffen?: (id: number) => void
  detailRahmen?: DetailRahmen
}


export default function Analysis({ settings, onGoToSettings, effectiveVdot, syncedFtp, syncedThreshold, workSplits: workSplitsProp, strideDataById: strideDataByIdProp, teil, offenId, onOffen, detailRahmen }: Props) {
  const [lokalId, setExpandedId] = useState<number | null>(null)
  const expandedId = offenId !== undefined ? offenId : lokalId
  // T-244: welche Glossar-ⓘ sind aufgeklappt (Set von Keys, unabhängig togglebar).
  const [openHelp, setOpenHelp] = useState<Set<string>>(new Set())
  function toggleHelp(key: string) {
    setOpenHelp(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  const [noteVersion, setNoteVersion] = useState(0)
  function onNoteSaved() { setNoteVersion(v => v + 1) }
  function toggleExpand(id: number) {
    if (onOffen) { onOffen(id); return }
    setExpandedId(prev => (prev === id ? null : id))
  }

  const d = useAnalysisData({ settings, effectiveVdot, syncedFtp, syncedThreshold, workSplitsProp, strideDataByIdProp })

  if (!d.hasStrava) {
    return (
      <div className="tab-content">
        <div className="strava-connect" style={{ padding: '32px 0' }}>
          <div className="strava-logo">📊</div>
          <h3>Keine Strava-Daten</h3>
          <p>Verbinde Strava um Analysen, VDOT-Trends und Wochenauswertungen zu sehen.</p>
          <button className="btn-primary" onClick={onGoToSettings}>
            Zu den Einstellungen
          </button>
        </div>
      </div>
    )
  }

  const liste = (
    <CoachSection
      recentActs={d.recentActs} syncLoading={d.syncLoading} syncedPlan={d.syncedPlan} tsbData={d.tsbData}
      expandedId={expandedId} onToggleExpand={toggleExpand} effectiveVdot={effectiveVdot} settings={settings}
      syncedThreshold={syncedThreshold} syncedTestRuns={d.syncedTestRuns} noteVersion={noteVersion} onNoteSaved={onNoteSaved}
      detailRahmen={detailRahmen}
    />
  )

  if (teil === 'einheiten') {
    return (
      <div className="tab-content">
        {liste}
        {expandedId !== null && !d.recentActs.some(a => a.id === expandedId) && detailRahmen?.(
          { titel: 'Einheit nicht gefunden' },
          <p>Diese Einheit ist nicht unter den letzten 14 Aktivitäten auf diesem Gerät.</p>,
        )}
      </div>
    )
  }

  return (
    <div className="tab-content">
      <WeekSection
        weekStats={d.weekStats} actualKmThisWeek={d.actualKmThisWeek} plannedKm={d.plannedKm}
        hasPlan={d.hasPlan} hasPlannedKm={d.hasPlannedKm} progressPct={d.progressPct} progressColor={d.progressColor}
        hasSyncedWeek={d.hasSyncedWeek} currentPhase={d.currentPhase} currentWeekNr={d.currentWeekNr} totalWeeks={d.totalWeeks}
      />
      <FormSection tsbData={d.tsbData} injury={d.injury} openHelp={openHelp} onToggleHelp={toggleHelp} />
      <FitnessTrendSection trend={d.trend} efTrend={d.efTrend} />
      <DurabilitySection durTrend={d.durTrend} />
      <IntensitySection intDist={d.intDist} />
      <StagnationSection stagnation={d.stagnation} />
      <AnalyticsStatusHint loading={d.analyticsLoading} partial={d.analyticsPartial} fetched={d.analyticsFetched} total={d.analyticsTotal} />
      <AdherenceSection adherence={d.adherence} />
      <StrideSection strideTrend={d.strideTrend} />
      {!teil && liste}
      <WeeklyKmSection last8Weeks={d.last8Weeks} planWeekMap={d.planWeekMap} maxChartKm={d.maxChartKm} />
      <LongtermSection weeklyStats={d.weeklyStats} last12Weeks={d.last12Weeks} planWeekMap={d.planWeekMap} maxChart12Km={d.maxChart12Km} />
      <DistributionSection sportWeekly={d.sportWeekly} />
      <PaceTableSection weeklyStats={d.weeklyStats} planWeekMap={d.planWeekMap} />
      <HikeSection allActs={d.allActs} />
    </div>
  )
}
