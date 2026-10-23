// Inhalt: Daten-Hook des Analyse-Tabs — Strava-Cache, Sync-Plan, Bulk-Streams und alle abgeleiteten Auswertungen; aus Analysis.tsx (T-299).
// Einstieg: useAnalysisData(args) -> AnalysisData (State + Effects + useMemo-Ableitungen, keine JSX).
// Abschnitte: State/Sync-Effects · Bulk-Stream-Effect (T-124-fix) · Memos (Laeufe, TSB, Trend, 80/20 ...) · Wochen-Soll (T-169).
// Regeln: UI-State (Aufklappen, Glossar, Notiz-Version) bleibt in Analysis.tsx; Rechenlogik in lib/.
// Logik-Kandidaten fuer lib/ (bewusst nicht verschoben, hier ohne Testabdeckung rein): Wochen-Soll/Fortschritt (progressPct/-Color), maxChartKm.

import { useState, useEffect, useMemo } from 'react'
import {
  getCachedActivities,
  syncActivities,
  getValidToken,
  parseRuns,
  parseAllActivities,
  computeWeeklyStats,
  computeWeeklyStatsBySport,
  vdotTrendFromActivities,
  efficiencyFactorTrend,
  thisWeekStatsBySport,
  computeAtlCtl,
  mondayOf,
  localISODate,
  loadAnalyticsStreams,
  type StravaActivity,
  type StrideDataEntry,
  type SyncedThreshold,
} from '../../lib/strava'
import {
  intensityDistribution,
  stagnationCheck,
  vdotAdherenceCheck,
  aggregateStrideTrend,
  injuryRisk,
  type InjuryRiskResult,
} from '../../lib/analytics'
import { durabilityTrend, loadAllDurability, type DurabilityTrend } from '../../lib/durability'
import { weeklyPlanStatus } from '../../lib/plan'
import type { AppSettings } from '../../lib/storage'
import { fetchSync, type SyncedPlan, type SyncData } from '../../lib/githubSync'

export interface AnalysisArgs {
  settings: AppSettings
  effectiveVdot: number
  syncedFtp?: number | null
  syncedThreshold?: SyncedThreshold | null
  workSplitsProp?: Record<string, number[]> | null
  strideDataByIdProp?: Record<string, { strideCount: number; strides: { peakPaceSec: number }[]; avgPeakPaceSec?: number }> | null
}

export function useAnalysisData({ settings, effectiveVdot, syncedFtp, syncedThreshold, workSplitsProp, strideDataByIdProp }: AnalysisArgs) {
  const [cached, setCached] = useState<StravaActivity[]>(getCachedActivities)
  const [syncedPlan, setSyncedPlan] = useState<SyncedPlan | null>(null)
  // T-184: sync.json-derived per-activity °C (id-as-string → value). Explicit state (not a
  // hidden module store) so it participates in the useMemo deps below — otherwise a sync that
  // resolves after the first render would be invisible to React (coordinator fix-loop finding).
  const [syncedActivityTemps, setSyncedActivityTemps] = useState<Record<string, number> | undefined>(undefined)
  // T-196/D-047: Desktop-resolved test-run results (sync.json `testRuns`), same fetchSync
  // roundtrip as syncedActivityTemps/syncedPlan — read-only, passed through to RunDetail.
  const [syncedTestRuns, setSyncedTestRuns] = useState<SyncData['testRuns']>(undefined)
  // T-270: Desktop-HF-Histogramme für sekundengenaue 80/20 — State, damit useMemo neu rechnet.
  const [syncedIntensityHist, setSyncedIntensityHist] = useState<SyncData['intensityHist']>(undefined)
  const [syncLoading, setSyncLoading] = useState(true)
  // T-124-fix: bulk-fetched stream/lap analytics — loaded once per mount when Strava is connected.
  const [localWorkSplits, setLocalWorkSplits]       = useState<Record<string, number[]> | null>(workSplitsProp ?? null)
  const [localStrideData, setLocalStrideData]       = useState<Record<string, StrideDataEntry> | null>(strideDataByIdProp ?? null)
  const [analyticsLoading, setAnalyticsLoading]     = useState(false)
  const [analyticsPartial, setAnalyticsPartial]     = useState(false)
  const [analyticsFetched, setAnalyticsFetched]     = useState(0)
  const [analyticsTotal, setAnalyticsTotal]         = useState(0)

  // Stale-while-revalidate: show cache immediately, delta-sync in background
  useEffect(() => {
    let mounted = true
    getValidToken().then(token => {
      if (!token) return
      syncActivities(52).then(fresh => {
        if (mounted && fresh && fresh.length > 0) setCached(fresh)
      }).catch(() => {})
    }).catch(() => {})
    return () => { mounted = false }
  }, [])

  // Load synced plan from GitHub (SSoT for deviation assessment)
  useEffect(() => {
    let mounted = true
    fetchSync()
      .then(result => {
        if (!mounted || !result) return
        setSyncedPlan(result.data.plan ?? null)
        setSyncedActivityTemps(result.data.activityTemps)
        setSyncedTestRuns(result.data.testRuns)
        setSyncedIntensityHist(result.data.intensityHist)
      })
      .catch(() => { /* offline — keep null */ })
      .finally(() => { if (mounted) setSyncLoading(false) })
    return () => { mounted = false }
  }, [])

  const hasStrava   = cached.length > 0

  // T-124-fix: Bulk-fetch streams (strides) + laps (VDOT adherence) once per mount.
  // mounted-guard (T-083 gotcha: async useEffect → setState-after-unmount).
  // Runs only when Strava activities are available; re-runs when cached activities change
  // so newly synced activities are picked up automatically.
  // Sequentially fetches missing data; cache-hits are free (localStorage, no API call).
  useEffect(() => {
    if (!hasStrava) return
    let mounted = true
    // T-260 P-03: a re-run (e.g. syncedActivityTemps resolving) used to start a second loop while
    // the first kept fetching — abort the old loop on cleanup.
    const ctrl = new AbortController()

    async function bulkFetch() {
      setAnalyticsLoading(true)
      try {
        const runs = parseRuns(cached, syncedActivityTemps)
        // Quality runs: workout_type==3, identified by checking cached raw activities
        const qualityIds = new Set(
          cached
            .filter(a => a.workout_type === 3)
            .map(a => a.id)
        )
        const qualityRuns = runs.filter(r => qualityIds.has(r.id))

        const result = await loadAnalyticsStreams(runs, qualityRuns, effectiveVdot, ctrl.signal)
        if (!mounted) return

        setLocalStrideData(result.strideDataById)
        setLocalWorkSplits(result.workSplits)
        setAnalyticsPartial(result.partial)
        setAnalyticsFetched(result.fetched)
        setAnalyticsTotal(result.total)
      } catch {
        // Silently ignore — analytics is best-effort, not critical path
      } finally {
        if (mounted) setAnalyticsLoading(false)
      }
    }

    bulkFetch()
    return () => { mounted = false; ctrl.abort() }
  // effectiveVdot change = new VDOT from sync → re-run to recalculate adherence thresholds.
  // syncedActivityTemps (T-184): a resolved sync must re-run durability signals with °C.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStrava, cached, effectiveVdot, syncedActivityTemps])

  // Expensive parse/aggregate — recompute when cached activities change OR when a resolved
  // sync brings freshly-fetched activityTemps (T-184 — must be an explicit dep, see comment above).
  const runs       = useMemo(() => parseRuns(cached, syncedActivityTemps), [cached, syncedActivityTemps])
  const allActs    = useMemo(() => parseAllActivities(cached, syncedActivityTemps), [cached, syncedActivityTemps])
  const recentActs = useMemo(() => allActs.slice(0, 14), [allActs])
  const weeklyStats  = useMemo(() => computeWeeklyStats(runs), [runs])
  const sportWeekly  = useMemo(() => computeWeeklyStatsBySport(cached), [cached])
  const weekStats    = useMemo(() => thisWeekStatsBySport(cached), [cached])
  // T-125/T-138: pass syncedFtp + syncedThreshold so Rides use bike_tss, Runs use rTSS/hrTSS
  const tsbData      = useMemo(
    () => hasStrava ? computeAtlCtl(cached, syncedFtp ?? undefined, syncedThreshold ?? undefined) : null,
    [cached, hasStrava, syncedFtp, syncedThreshold],
  )
  // T-144: ACWR + CTL-Ramp injury risk (shares dailyLoadSeries with computeAtlCtl)
  const injury: InjuryRiskResult | null = useMemo(
    () => hasStrava ? injuryRisk(cached, syncedFtp ?? undefined, syncedThreshold ?? undefined) : null,
    [hasStrava, cached, syncedFtp, syncedThreshold],
  )
  const trend        = useMemo(
    () => hasStrava ? vdotTrendFromActivities(runs, effectiveVdot, settings.maxHr, settings.restHr) : null,
    [hasStrava, runs, effectiveVdot, settings.maxHr, settings.restHr],
  )
  const efTrend      = useMemo(
    () => hasStrava ? efficiencyFactorTrend(runs, settings.maxHr, settings.restHr) : null,
    [hasStrava, runs, settings.maxHr, settings.restHr],
  )
  // T-142: Durability-Trend aus localStorage-Cache (befüllt von loadAnalyticsStreams).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const durTrend: DurabilityTrend | null = useMemo(
    () => hasStrava ? durabilityTrend(loadAllDurability()) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasStrava, analyticsFetched, analyticsPartial],
  )

  // T-124: four new analytics — each independent signal with its own guard
  const intDist = useMemo(
    // T-269: LTHR verschiebt die Easy-Grenze auf die aerobe Schwelle (0.90·LTHR).
    () => hasStrava ? intensityDistribution(runs, settings.maxHr, settings.restHr, 12, syncedThreshold?.lthr ?? null, syncedIntensityHist) : null,
    [hasStrava, runs, settings.maxHr, settings.restHr, syncedThreshold, syncedIntensityHist],
  )
  const stagnation = useMemo(
    () => hasStrava && trend ? stagnationCheck(
      runs,
      trend ? { delta: trend.delta, insufficientEffortRuns: trend.insufficientEffortRuns } : null,
      settings.maxHr, settings.restHr, 8, 0.3,
      efTrend ? { deltaPct: efTrend.deltaPct ?? undefined, noHrData: efTrend.noHrData } : undefined,
      // T-168: Kohärenz-Guard — injuryRisk-ACWR-Zone unterdrückt Cause B bei "underload".
      injury?.acwrZone,
      syncedThreshold?.lthr ?? null,
      syncedIntensityHist,
    ) : null,
    [hasStrava, trend, efTrend, runs, settings.maxHr, settings.restHr, injury, syncedThreshold, syncedIntensityHist],
  )
  // T-124-fix: use local bulk-fetched state; props serve as optional external override.
  const workSplits     = localWorkSplits     ?? workSplitsProp     ?? null
  const strideDataById = localStrideData     ?? strideDataByIdProp ?? null

  const adherence = useMemo(
    () => hasStrava && workSplits ? vdotAdherenceCheck(runs, effectiveVdot, workSplits) : null,
    [hasStrava, runs, effectiveVdot, workSplits],
  )
  const strideTrend = useMemo(
    () => hasStrava && strideDataById ? aggregateStrideTrend(strideDataById, runs) : null,
    [hasStrava, runs, strideDataById],
  )

  const last8Weeks   = useMemo(() => weeklyStats.slice(-8), [weeklyStats])
  const last12Weeks  = useMemo(() => weeklyStats.slice(-12), [weeklyStats])

  // Planned km for "Diese Woche" — sync.json (Desktop) is the only source of truth (T-169).
  // No synced plan → plannedKm/totalWeeks stay null, UI shows "—" instead of a fabricated number.
  const syncedCurrentMonday = localISODate(mondayOf(new Date()))
  const syncedCurrentW = syncedPlan?.weeks.find(w => w.week_start === syncedCurrentMonday)
    ?? syncedPlan?.weeks.find(w => w.is_current)
    ?? null
  const plannedKmFromSync  = syncedCurrentW?.planned_km ?? null
  const currentPhase       = syncedCurrentW?.phase ?? ''
  const currentWeekNr      = syncedCurrentW?.week_nr ?? 0
  const totalWeeks         = syncedPlan?.weeks.length ?? null

  const actualKmThisWeek = hasStrava ? weekStats.run.km : 0
  const plannedKm        = plannedKmFromSync
  // T-169 follow-up: weeklyPlanStatus() is the single source of truth distinguishing
  // "no synced plan" from "plan says 0 km" (real injury-break/vacation week, T-131).
  const planStatus        = weeklyPlanStatus(plannedKm)
  const hasPlan            = planStatus !== 'no-plan'
  const hasPlannedKm       = planStatus === 'planned' && plannedKm !== null
  const progressPct      = hasPlannedKm ? Math.min(100, (actualKmThisWeek / plannedKm) * 100) : 0
  const progressColor    = hasPlannedKm
    ? (progressPct >= 80 ? '#4CAF50' : progressPct >= 50 ? '#FFC107' : '#e53935')
    : undefined

  // Build planned km map per week — synced plan only, no local fallback (T-169)
  const planWeekMap = useMemo(() => {
    const map = new Map<string, number>()
    if (syncedPlan) {
      for (const week of syncedPlan.weeks) map.set(week.week_start, week.planned_km)
    }
    return map
  }, [syncedPlan])

  // Max planned km for chart scaling
  const maxChartKm = Math.max(
    ...last8Weeks.map(w => {
      const key = localISODate(w.weekStart)
      return Math.max(w.actualKm, planWeekMap.get(key) ?? 0)
    }),
    1,
  )
  const maxChart12Km = Math.max(
    ...last12Weeks.map(w => {
      const key = localISODate(w.weekStart)
      return Math.max(w.actualKm, planWeekMap.get(key) ?? 0)
    }),
    1,
  )

  const syncedWeekPresent = syncedCurrentW !== null

  return {
    hasStrava, allActs, recentActs, weeklyStats, sportWeekly, weekStats, tsbData, injury, trend, efTrend, durTrend,
    intDist, stagnation, adherence, strideTrend, last8Weeks, last12Weeks, planWeekMap, maxChartKm, maxChart12Km,
    syncedPlan, syncedTestRuns, syncLoading, analyticsLoading, analyticsPartial, analyticsFetched, analyticsTotal,
    actualKmThisWeek, plannedKm, hasPlan, hasPlannedKm, progressPct, progressColor,
    hasSyncedWeek: syncedWeekPresent, currentPhase, currentWeekNr, totalWeeks,
  }
}

export type AnalysisData = ReturnType<typeof useAnalysisData>
