// Inhalt: Plan-Abgleich einer gelaufenen Einheit und Ausführungs-Urteil bzw. Testlauf-Ergebnis.
// Einstieg: planCheck (Prüfpunkte Distanz/Strides/Tempo), executionSlot (T-196), Typ TestRunResult.
// Regeln: pure Funktionen, keine Anzeige; Plan-Abgleich der Belastungen in lib/strava/planMatch.

import type { ActivitySummary, WorkoutClassification, ActivityStreams } from './strava'
import type { analyzeRun } from './vdot'
import type { WorkoutSession } from './plan'
import { sessionExecutionQuality, executionBadgeParts } from './analytics'
import type { PlanMatchResult } from './strava/planMatch'

// T-221: exported (no RTL in this repo, see the `executionSlot` note above) — planCheck used to
// match against `planned.session`, which `syncedSessionToWorkout` (lib/syncedSession) always sets to
// `typ` (e.g. "Speed", "Qualität ⭐"). Neither the rep-count regex nor the tempo keyword-match
// ever fired against a real synced session: "Speed" has no digit, "Qualität ⭐" has no
// "tempo"/"marathon-pace" substring. The actual workout text (rep counts, MP/T-Pace markers)
// lives in `vorgabe`/`struktur` — both checks now read from there instead.
export function planCheck(planned: WorkoutSession, act: ActivitySummary, classification: WorkoutClassification | null, analysis: ReturnType<typeof analyzeRun>, planMatch: PlanMatchResult | null = null, nurStrecke = false): { icon: string; text: string; color: string }[] {
  const checks: { icon: string; text: string; color: string }[] = []
  // T-307 (Desktop T-311): hat der plan-gefuehrte Abgleich die Einheit gefunden, sind die Ø-Pace-/
  // Generik-Hinweise (Strides-Zaehlung, „Durchschnitt Easy“) ueberholt — das die Belastungs-Liste bewertet.
  // nurStrecke (T-348): nach einer Korrektur oder ohne Tempo sagt der Durchschnitt nichts über die Einheit.
  const planDecided = nurStrecke || (!!planMatch && (planMatch.status === 'found' || planMatch.status === 'partial'))
  const plannedKm = typeof planned.distanzKm === 'number' ? planned.distanzKm : parseFloat(String(planned.distanzKm))

  if (!isNaN(plannedKm) && plannedKm > 0) {
    const pct = act.distanceKm / plannedKm
    if (pct >= 0.90)       checks.push({ icon: '✅', text: `Distanz: ${act.distanceKm} km (geplant ${plannedKm} km)`, color: '#4CAF50' })
    else if (pct >= 0.75)  checks.push({ icon: '🟡', text: `Distanz: ${act.distanceKm} km — etwas kürzer als geplant ${plannedKm} km`, color: '#FFC107' })
    else                   checks.push({ icon: '⚠️', text: `Distanz: nur ${act.distanceKm} km von ${plannedKm} km`, color: '#e53935' })
  }

  // Rep count lives in "8×100m"-style markers inside vorgabe or struktur — check both, Desktop
  // phrases some sessions with the marker only in one of the two fields.
  const strideMatch = `${planned.vorgabe} ${planned.struktur}`.match(/(\d+)[×x]100m/)
  if (planDecided) {
    // Strides/Tempo bewertet der Plan-Abgleich (PlanMatchPanel)
  } else if (strideMatch && classification) {
    const targetN = parseInt(strideMatch[1])
    const actualN = classification.strides.length
    if (actualN >= targetN)          checks.push({ icon: '✅', text: `Strides: ${actualN} erkannt (${targetN} geplant)`, color: '#4CAF50' })
    else if (actualN >= targetN - 1) checks.push({ icon: '🟡', text: `Strides: ${actualN} erkannt (${targetN} geplant — fast vollständig)`, color: '#FFC107' })
    else                             checks.push({ icon: '⚠️', text: `Strides: nur ${actualN} erkannt (${targetN} geplant)`, color: '#e53935' })
  } else if (strideMatch && !classification) {
    const targetN = parseInt(strideMatch[1])
    checks.push({ icon: '📈', text: `${targetN} Strides geplant — Pace-Verlauf laden um zu prüfen`, color: '#FF9800' })
  }

  // T-208: `.includes('Qualität')`, not equality — typ carries a variable emoji suffix
  // (Qualität ⭐ vs. Qualität ⭐⭐). `vorgabe` MP/T-Pace catches non-"Qualität"-labelled
  // tempo/marathon-pace work (none currently exist, but the ticket's contract allows either).
  const isTempoSession = planned.typ.includes('Qualität') || /\bMP\b|T-Pace/.test(planned.vorgabe)
  if (isTempoSession && !planDecided) {
    if (analysis.zoneCode === 'M' || analysis.zoneCode === 'T') {
      checks.push({ icon: '✅', text: `Tempo korrekt — Pace im ${analysis.zoneName}-Bereich`, color: '#4CAF50' })
    } else if (analysis.zoneCode === 'E') {
      checks.push({ icon: '🟡', text: `Durchschnitt Easy — Tempo-Abschnitt evtl. kürzer als geplant`, color: '#FFC107' })
    }
  }

  return checks
}

// T-196/D-047: a test-run activity has no target pace — an execution verdict there is
// meaningless (D-040), so it is suppressed entirely and replaced by the Desktop-formatted
// test result. Extracted as a pure function (independent of DOM/hooks) so the branching +
// text composition is directly unit-testable without mounting the component.
export type TestRunResult = { vdot: number; reliable: boolean; text: string }
export type ExecutionSlot =
  | { kind: 'testRun'; text: string }
  | { kind: 'execution'; label: string; detail: string; color: string }
  | null

export function executionSlot(
  classification: WorkoutClassification | null,
  testRuns: Record<string, TestRunResult> | undefined,
  act: ActivitySummary,
  vdot: number,
  streams: ActivityStreams | null,
): ExecutionSlot {
  if (!classification) return null
  const testRun = testRuns?.[String(act.id)]
  if (testRun) return { kind: 'testRun', text: testRun.text }
  const exq = executionBadgeParts(sessionExecutionQuality(classification, vdot, act.distanceKm, streams))
  if (!exq) return null
  // T-193/D-040: bei n_reps==1 sind Fade/CV Formel-Artefakte (keine Messwerte) — nicht
  // als irreführende "0%" zeigen, Einstufung dann erkennbar nur auf die Pace-Treffer stützen.
  const detail = exq.showFadeCv
    ? `Zeit im Ziel ${exq.timeInTargetPct}% · Fade ${exq.repFadePct}% · CV ${exq.splitCvPct}%`
    : `Zeit im Ziel ${exq.timeInTargetPct}% (Einzelmessung — Fade/CV nicht ermittelbar)`
  return { kind: 'execution', label: exq.label, detail, color: exq.color }
}
