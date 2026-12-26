// Inhalt: Auswertung einer Aktivität je Sportart (aus CoachSection, T-347).

import type { analyzeRun, analyzeRide } from '../../lib/vdot'
import type { SyncedPlan, SyncData } from '../../lib/githubSync'
import RunDetail from '../RunDetail'
import { RideDetail } from './RideDetail'
import { bewerteAktivitaet, type BewertungEingabe } from './bewertung'

interface Props extends BewertungEingabe {
  syncedPlan: SyncedPlan | null
  syncedTestRuns: SyncData['testRuns']
  onNoteSaved: () => void
}

export default function AktivitaetDetail({ syncedTestRuns, onNoteSaved, ...eingabe }: Props) {
  const { act, syncedPlan, effectiveVdot } = eingabe
  const { phase, plannedSession, analysis, deviation } = bewerteAktivitaet(eingabe)
  if (!analysis && act.actType !== 'hike') return null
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
