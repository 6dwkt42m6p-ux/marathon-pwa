// Inhalt: Abschnitt "Coach-Auswertung (letzte 14)" — Aktivitätskarten mit Zonen-Badge, Plan-Abweichung, Detail-Aufklappen; aus Analysis.tsx (T-299).
// Einstieg: CoachSection(props) rendert die Liste; ActivityCard = eine Karte (Plan-Zuordnung nur aus synced Plan, T-169).
// Regeln: kein eigener State — expandedId/noteVersion halten Analysis; Rechenlogik in lib/vdot + lib/plan.

import type { ReactNode } from 'react'
import { DAY_TAGS, type SyncedThreshold } from '../../lib/strava'
import { analyzeRun, analyzeRide, isWorkoutActivity } from '../../lib/vdot'
import {
  assessDeviation, assessDeviationForRestDay, syncedWeekForDate, syncedSessionForTag, weekHasSessionError,
  syncedSessionsForTag, isRolleSession,
  type WorkoutSession, type PlanDeviation,
} from '../../lib/plan'
import type { AppSettings } from '../../lib/storage'
import { loadNote } from '../../lib/storage'
import type { SyncedPlan, SyncedPlanSession, SyncData } from '../../lib/githubSync'
import { resolveNote } from '../../lib/notesSync'
import RunDetail from '../RunDetail'
import type { AnalysisData } from './useAnalysisData'
import { syncedSessionToWorkout } from './helpers'
import { RideDetail } from './RideDetail'

type Act = AnalysisData['recentActs'][number]

// T-346: die neue Ansicht zeigt das Detail nicht in der Karte, sondern in ihrem Detailfeld.
export type DetailRahmen = (kopf: { titel: string; unter?: string }, inhalt: ReactNode) => ReactNode

interface CardProps {
  act: Act
  actIdx: number
  isExpanded: boolean
  onToggleExpand: (id: number) => void
  syncedPlan: SyncedPlan | null
  tsb: number | undefined
  effectiveVdot: number
  settings: AppSettings
  syncedThreshold: SyncedThreshold | null | undefined
  syncedTestRuns: SyncData['testRuns']
  noteVersion: number
  onNoteSaved: () => void
  detailRahmen?: DetailRahmen
}

function ActivityCard({ act, actIdx, isExpanded, onToggleExpand, syncedPlan, tsb: tsbNow, effectiveVdot, settings, syncedThreshold, syncedTestRuns, noteVersion, onNoteSaved, detailRahmen }: CardProps) {

  // Planned session: only from synced plan (SSoT) — no local generator fallback (T-169)
  const actTag = DAY_TAGS[act.date.getDay()]
  const syncedWeek = syncedPlan ? syncedWeekForDate(syncedPlan, act.date) : null
  // Phase from synced week only. '—' when no synced week for this date — never invent
  // a phase (old getPhaseForDate defaulted to 'Aufbau', which was a fabricated claim).
  // analyzeRun() treats an unmatched basePhase as neutral (no Basis/Taper/Peak-specific
  // verdict text), so '—' degrades gracefully instead of asserting a wrong phase.
  const phase          = syncedWeek?.phase ?? '—'
  const syncedSession: SyncedPlanSession | null = syncedWeek
    ? syncedSessionForTag(syncedWeek, actTag, act.actType)
    : null
  // plannedSession shape for RunDetail (display only — uses WorkoutSession interface)
  const plannedSession: WorkoutSession | null = syncedSession
    ? syncedSessionToWorkout(syncedSession)
    : null

  let analysis: ReturnType<typeof analyzeRun> | ReturnType<typeof analyzeRide> | null = null
  let zoneBadgeColor = '#42A5F5'
  let zoneBadgeLabel = ''

  if (act.actType === 'run') {
    // T-218 Fix-Loop 1: Prädikat als geprüfte Funktion (vdot.test.ts), nicht inline —
    // Analysis.tsx hat keine eigene Testdatei, eine Inline-Mutation bliebe unbemerkt.
    const isWorkout = isWorkoutActivity(act.workoutType)
    analysis = analyzeRun(
      act.paceSec,
      act.distanceKm,
      act.avgHr,
      act.maxHr,
      effectiveVdot,
      settings.maxHr,
      settings.restHr,
      phase,
      isWorkout,
      act.isTrail,
      act.tempC,
      syncedThreshold?.lthr ?? null,  // T-271: Friel-Zonen, sobald der Desktop eine LTHR synct
    )
    const ra = analysis as ReturnType<typeof analyzeRun>
    zoneBadgeColor = ra.zoneColor
    zoneBadgeLabel = ra.zoneCode
  } else if (act.actType === 'ride') {
    analysis = analyzeRide(
      act.durationSec,
      act.speedKmh ?? 0,
      act.avgHr,
      settings.maxHr,
      settings.restHr,
    )
    const rideA = analysis as ReturnType<typeof analyzeRide>
    zoneBadgeColor = rideA.color
    zoneBadgeLabel = rideA.hrZoneCode
  } else {
    zoneBadgeLabel = 'Hike'
    zoneBadgeColor = '#9C27B0'
  }

  const dateStr = act.date.toLocaleDateString('de-AT', { day: '2-digit', month: 'short' })
  const actIcon = act.isTrail ? '🏔️' : act.actType === 'run' ? '🏃' : act.actType === 'ride' ? '🚴' : '🥾'

  // Deviation badge for last 7 activities — only from synced plan (SSoT)
  // T-157: skip when Desktop flagged the week with a session-build error — sessions=[]
  // would falsely trigger "Ruhetag trainiert" for every activity in that week.
  let deviation: PlanDeviation | null = null
  if (actIdx < 7 && syncedPlan && syncedWeek && !weekHasSessionError(syncedWeek)) {
    const tsb = tsbNow ?? 0
    if (!syncedSession) {
      // Keine passende Einheit: Ruhetag oder nur Rolle geplant (T-337)
      const rollePlanned = syncedSessionsForTag(syncedWeek, DAY_TAGS[act.date.getDay()]).some(isRolleSession)
      deviation = assessDeviationForRestDay(act, tsb, rollePlanned)
    } else {
      // null classification is fine — assessDeviation handles it
      deviation = assessDeviation(syncedSessionToWorkout(syncedSession), act, null, tsb)
    }
  }

  const BADGE_LABELS: Record<string, string> = {
    plangemäß: '📋 plangemäß',
    mehr:      '↗️ mehr',
    weniger:   '↘️ weniger',
    ruhetag:   '💤 Ruhetag trainiert',
    'statt-rolle': '🔁 Lauf statt Rolle',
    frei:      '',  // no plan — don't show badge
  }

  function detail() {
    return act.actType === 'run' ? (
      <RunDetail
        analysis={analysis as ReturnType<typeof analyzeRun>}
        act={act}
        phase={phase}
        plannedSession={plannedSession}
        deviation={deviation}
        vdot={effectiveVdot}
        onNoteSaved={onNoteSaved}
        syncedNotes={syncedPlan?.notes}
        gelG={syncedPlan?.fuel?.gel_g}
        testRuns={syncedTestRuns}
      />
    ) : act.actType === 'ride' ? (
      <RideDetail analysis={analysis as ReturnType<typeof analyzeRide>} act={act} />
    ) : (
      <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>
        Wanderung · {act.distanceKm} km · {act.elevationM} m Höhe
      </div>
    )
  }

  // T-156: merge local + synced note; noteVersion ensures re-render after save
  const hasNote = noteVersion >= 0 && resolveNote(loadNote(act.id), syncedPlan?.notes?.[String(act.id)] ?? null) !== null
  return (
    <div className="activity-card">
      <div
        className="activity-header"
        onClick={() => onToggleExpand(act.id)}
        {...(detailRahmen && {
          role: 'button', tabIndex: 0, 'aria-expanded': isExpanded,
          onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleExpand(act.id) } },
        })}
      >
        <span style={{ fontSize: '16px' }}>{actIcon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '160px' }}>
              {act.name}
            </span>
            {deviation && deviation.badge !== 'frei' && (
              <span style={{
                fontSize: '10px',
                padding: '1px 5px',
                borderRadius: '8px',
                background: `${deviation.badgeColor}22`,
                color: deviation.badgeColor,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                fontWeight: 600,
              }}>
                {BADGE_LABELS[deviation.badge]}
              </span>
            )}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-2)' }}>
            {dateStr} ·{' '}
            {act.actType === 'ride'
              ? `${act.durationSec > 0 ? Math.round(act.durationSec / 60) : 0} min`
              : `${act.distanceKm} km`}
            {act.avgHr ? ` · ♡ ${Math.round(act.avgHr)}` : ''}
          </div>
        </div>
        <div
          style={{
            fontSize: '11px',
            fontWeight: 700,
            padding: '3px 8px',
            borderRadius: '12px',
            background: `${zoneBadgeColor}22`,
            color: zoneBadgeColor,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {zoneBadgeLabel}
        </div>
        {hasNote && (
          <span style={{ fontSize: '12px', marginLeft: '2px', flexShrink: 0 }} title="Notiz vorhanden">📝</span>
        )}
        <span style={{ fontSize: '10px', color: 'var(--text-2)', marginLeft: '4px' }}>
          {isExpanded ? '▲' : '▼'}
        </span>
      </div>

      {isExpanded && analysis && (detailRahmen
        ? detailRahmen({ titel: act.name, unter: dateStr }, detail())
        : <div className="activity-detail">{detail()}</div>)}
    </div>
  )
}

export function CoachSection({ recentActs, syncLoading, syncedPlan, tsbData, expandedId, onToggleExpand, effectiveVdot, settings, syncedThreshold, syncedTestRuns, noteVersion, onNoteSaved, detailRahmen }: {
  recentActs: AnalysisData['recentActs']
  syncLoading: boolean
  syncedPlan: SyncedPlan | null
  tsbData: AnalysisData['tsbData']
  expandedId: number | null
  onToggleExpand: (id: number) => void
  effectiveVdot: number
  settings: AppSettings
  syncedThreshold: SyncedThreshold | null | undefined
  syncedTestRuns: SyncData['testRuns']
  noteVersion: number
  onNoteSaved: () => void
  detailRahmen?: DetailRahmen
}) {
  return (
    <>
      <div className="section-title">Coach-Auswertung (letzte 14)</div>
      {!syncLoading && !syncedPlan && (
        <div className="activity-card" style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }}>
          Plan wird am Desktop berechnet — einmal Desktop-App öffnen um Plan-Abweichungen zu sehen.
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {recentActs.length === 0 && (
          <div style={{ fontSize: '13px', color: 'var(--text-2)', padding: '12px 0' }}>
            Keine Aktivitäten vorhanden.
          </div>
        )}
        {recentActs.map((act, actIdx) => (
          <ActivityCard
            key={act.id}
            act={act}
            actIdx={actIdx}
            isExpanded={expandedId === act.id}
            onToggleExpand={onToggleExpand}
            syncedPlan={syncedPlan}
            tsb={tsbData?.tsb}
            effectiveVdot={effectiveVdot}
            settings={settings}
            syncedThreshold={syncedThreshold}
            syncedTestRuns={syncedTestRuns}
            noteVersion={noteVersion}
            onNoteSaved={onNoteSaved}
            detailRahmen={detailRahmen}
          />
        ))}
      </div>
    </>
  )
}
