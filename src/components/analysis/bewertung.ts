// Inhalt: Zuordnung einer Aktivität zum Plan samt Zonen-Analyse (aus CoachSection, T-347).
// Einstieg: bewerteAktivitaet(...) — genutzt von der Coach-Auswertung und der Einheit im neuen Plan.

import { DAY_TAGS, type SyncedThreshold } from '../../lib/strava'
import { analyzeRun, analyzeRide, isWorkoutActivity } from '../../lib/vdot'
import {
  assessDeviation, assessDeviationForRestDay, syncedWeekForDate, syncedSessionForTag, weekHasSessionError,
  syncedSessionsForTag, isRolleSession,
  type WorkoutSession, type PlanDeviation,
} from '../../lib/plan'
import type { AppSettings } from '../../lib/storage'
import type { SyncedPlan, SyncedPlanSession } from '../../lib/githubSync'
import type { AnalysisData } from './useAnalysisData'
import { syncedSessionToWorkout } from './helpers'

export interface BewertungEingabe {
  act: AnalysisData['recentActs'][number]
  syncedPlan: SyncedPlan | null
  /** nur dann Plan-Abweichung (Coach-Liste: die letzten 7) */
  mitAbweichung: boolean
  tsb: number | undefined
  effectiveVdot: number
  settings: AppSettings
  syncedThreshold: SyncedThreshold | null | undefined
}

export function bewerteAktivitaet({ act, syncedPlan, mitAbweichung, tsb: tsbNow, effectiveVdot, settings, syncedThreshold }: BewertungEingabe) {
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

  // Deviation badge for last 7 activities — only from synced plan (SSoT)
  // T-157: skip when Desktop flagged the week with a session-build error — sessions=[]
  // would falsely trigger "Ruhetag trainiert" for every activity in that week.
  let deviation: PlanDeviation | null = null
  if (mitAbweichung && syncedPlan && syncedWeek && !weekHasSessionError(syncedWeek)) {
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

  return { phase, plannedSession, analysis, zoneBadgeColor, zoneBadgeLabel, deviation }
}
