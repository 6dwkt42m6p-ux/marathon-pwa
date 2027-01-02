// Inhalt: Gemeinsame Daten für Heute und Plan: Sync-Plan, Aktivitäten, Wochenliste.

import { useMemo } from 'react'
import { useSyncData } from '../../hooks/useSyncData'
import { getCachedActivities, parseAllActivities } from '../../lib/strava'
import { isPlanStale } from '../../lib/plan'
import { wochenListe, type Renntermin } from '../../lib/planAnsicht'
import type { AppSettings } from '../../lib/storage'

export function usePlanDaten(settings: AppSettings, activitiesVersion: number) {
  const { data, plan, loading, ausKopie, setWeekMap } = useSyncData()
  const temps = data?.activityTemps
  const cached = useMemo(() => getCachedActivities(), [activitiesVersion])  // eslint-disable-line react-hooks/exhaustive-deps
  const acts = useMemo(() => parseAllActivities(cached, temps), [cached, temps])
  const wochen = useMemo(() => wochenListe(plan, acts), [plan, acts])
  const veraltet = !!plan && (
    isPlanStale(plan, settings.raceDate1, settings.raceDate2, data?.settings ?? null) || !!data?.planRecomputeRequested
  )
  const rennen: Renntermin[] = [
    { datum: settings.raceDate1, typ: settings.raceType1 }, { datum: settings.raceDate2, typ: settings.raceType2 },
  ]
  return { rennen, data, plan, loading, ausKopie, setWeekMap, cached, acts, wochen, veraltet }
}

export type PlanDaten = ReturnType<typeof usePlanDaten>
