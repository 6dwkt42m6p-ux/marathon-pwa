// Inhalt: Auswertung eines Laufs — Verlauf und Runden laden, Einheit erkennen, mit dem Plan abgleichen (aus RunDetail, T-348).
// Einstieg: useLaufAnalyse({ act, vdot, testRuns, struktur, ausCache }) — genutzt von src/ui/einheiten.
// Regeln: Abruf über lib/strava (Cache zuerst); eine Korrektur des Nutzers wirkt erst hier beim Lesen.

import { useEffect, useMemo, useState } from 'react'
import {
  fetchActivityStreams, fetchActivityLaps, liesVerlauf, classifyWorkoutStructure, localISODate,
  type ActivitySummary, type WorkoutClassification, type ActivityStreams,
} from '../lib/strava'
import { testVdotAnchors, vdotAt } from '../lib/vdotAt'
import { analyzeWorkoutLaps, type WorkoutLapAnalysis } from '../lib/vdot'
import type { WorkoutStrukturDaten } from '../lib/plan'
import { activeLabel, applyLabelToCls } from '../lib/strava/labels'
import { useRunLabels } from '../lib/runLabels'
import { findLabelledBlocks, matchWithLabel, matchBlocksToPlan, type PlanMatchResult } from '../lib/strava/planMatch'
import type { TestRunResult } from '../lib/planCheck'

interface Args {
  act: ActivitySummary
  vdot: number
  testRuns: Record<string, TestRunResult> | undefined
  struktur: WorkoutStrukturDaten | null
  /** Schon geladenen Verlauf sofort zeigen, ohne Abruf. */
  ausCache?: boolean
}

export function useLaufAnalyse({ act, vdot, testRuns, struktur, ausCache }: Args) {
  const [streams,        setStreams]        = useState<ActivityStreams | null>(null)
  const [loadingStream,  setLoadingStream]  = useState(!!ausCache)
  const [streamErr,      setStreamErr]      = useState<string | null>(null)
  const [lapData,        setLapData]        = useState<WorkoutLapAnalysis | null>(null)
  const [loadingLaps,    setLoadingLaps]    = useState(false)
  const [lapErr,         setLapErr]         = useState<string | null>(null)

  useEffect(() => {
    if (!ausCache) return
    let da = true
    void liesVerlauf(act.id).then(s => {
      if (!da) return
      if (s) setStreams(s)
      setLoadingStream(false)
    })
    return () => { da = false }
  }, [act.id, ausCache])

  // T-344: Klassifikation, Plan-Abgleich und Auswertung mit dem VDOT des Lauftags (Python vdot_at).
  const runVdot = vdotAt(localISODate(act.date), testVdotAnchors(testRuns), vdot)
  const erkannt: WorkoutClassification | null = useMemo(() => streams
    ? classifyWorkoutStructure(streams.time, streams.velocity_smooth, streams.heartrate, runVdot, streams.distance)
    : null, [streams, runVdot])
  const korrektur = activeLabel(useRunLabels(), act.id)   // T-348
  const classification = useMemo(
    () => applyLabelToCls(erkannt, korrektur, findLabelledBlocks(streams, erkannt, korrektur, runVdot)), [erkannt, korrektur, streams, runVdot])

  async function loadLaps(vdotVal: number) {
    setLoadingLaps(true); setLapErr(null)
    try {
      const laps = await fetchActivityLaps(act.id)
      if (laps === 'rate_limited') { setLapErr('Strava-Rate-Limit erreicht — bitte in ein paar Minuten erneut versuchen.'); return }
      if (!laps || laps.length === 0) { setLapErr('Keine Lap-Daten verfügbar — bitte Lap-Taste auf der Uhr nutzen.'); return }
      const result = analyzeWorkoutLaps(laps, vdotVal)
      if (!result) setLapErr('Zu wenige Laps für Intervallauswertung.')
      else         setLapData(result)
    } catch { setLapErr('Fehler beim Laden der Lap-Daten.') }
    finally   { setLoadingLaps(false) }
  }

  async function loadStreams() {
    setLoadingStream(true); setStreamErr(null)
    try {
      const fetchedStreams = await fetchActivityStreams(act.id)
      if (fetchedStreams === 'rate_limited') {
        setStreamErr('Strava-Rate-Limit erreicht — bitte in ein paar Minuten erneut versuchen.')
      } else if (!fetchedStreams || fetchedStreams.velocity_smooth.length === 0) {
        setStreamErr('Keine Stream-Daten verfügbar.')
      } else {
        setStreams(fetchedStreams)
      }
    } catch { setStreamErr('Fehler beim Laden der Stream-Daten.') }
    finally { setLoadingStream(false) }
  }

  // T-247: Plan-first Auswertung (AC2/AC3-Reihenfolge): (a) geplante Session des Tages
  // (plannedSession, gesyncte Desktop-Session inkl. struktur_daten), (b) bei struktur_daten
  // vorhanden Match-Versuch, (c) bei fehlendem Match Fallback auf den unveraenderten
  // generischen Pfad (WorkoutBadge + executionSlot). T-196/D-047 Testlauf-Vorrang bleibt
  // erhalten: ein Zeitfahren bekommt nie ein plan-basiertes Ausfuehrungs-Verdikt, der
  // Plan-Match wird fuer Testlauf-Tage erst gar nicht versucht.
  const testRun = testRuns?.[String(act.id)]
  const plannedStruktur = struktur
  // T-307: plan-gefuehrte Segmentsuche (strava/planMatch, Zwilling streams_plan_match) — primaer
  // auch bei partial/missed; generischer Block-Abgleich nur noch als Fallback (matched).
  const planMatch: PlanMatchResult | null =
    !testRun && classification && plannedStruktur
      ? matchWithLabel(matchBlocksToPlan(erkannt, plannedStruktur, streams, runVdot), plannedStruktur, korrektur, streams, runVdot)
      : null
  const streamKm = streams?.distance?.length ? (streams.distance[streams.distance.length - 1] ?? 0) / 1000 : 0

  return { streams, loadingStream, streamErr, loadStreams, lapData, loadingLaps, lapErr, loadLaps, runVdot, korrektur, erkannt, classification, planMatch, plannedStruktur, testRun, streamKm }
}
