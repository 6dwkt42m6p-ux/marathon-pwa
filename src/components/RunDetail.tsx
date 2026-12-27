// Inhalt: Detailansicht einer Aktivitaet (Lauf) mit Plan-Abgleich und Notiz.
// Einstieg: default export RunDetail; planCheck, executionSlot, PlanMatchPanel, showPlanMatch (RunDetail.test.ts).
// Abschnitte: Helfer (Pace-Anzeige via vdot.formatPace, T-288) · planCheck/executionSlot · WorkoutBadge
//   · PlanMatchPanel + PlanSegmentBar (Plan-first T-307, Desktop-Vorbild T-306) · RunDetail.
// Regeln: nur UI; Streams/Laps via lib/strava, Analyse via lib/vdot + lib/analytics, Plan-Abgleich via
//   lib/strava/planMatch (nicht im strava-Index, Zyklus-Gate).

import { useState } from 'react'
import type { ActivitySummary, WorkoutClassification, ActivityStreams } from '../lib/strava'
import { analyzeRun, formatPace } from '../lib/vdot'
import { canLogFuel, gelSize } from '../lib/fuelLog'
import type { WorkoutSession, PlanDeviation, WorkoutStrukturDaten } from '../lib/plan'
import { sessionExecutionQuality, executionBadgeParts, dataQualityScore } from '../lib/analytics'
import { LABEL_NAMES, labelText } from '../lib/strava/labels'
import {
  planMatchStatusText, planMatchHeaderSuffix, PLAN_KIND_HEADER_LABELS, planMatchResultText, isOpenOutcome,
  type PlanMatchResult,
} from '../lib/strava/planMatch'
import { pyRound } from '../lib/pyRound'
import { helpText } from '../lib/glossary'
import { HelpToggle } from './analysis/HelpToggle'
import { FuelLogInput } from './FuelLogInput'
import { useLaufAnalyse } from './useLaufAnalyse'
import { useNotiz } from './useNotiz'
import type { SyncedNote } from '../lib/notesSync'

const ZONE_COLORS: Record<string, string> = {
  Z1: '#42A5F5', Z2: '#4CAF50', Z3: '#FFC107', Z4: '#FF9800', Z5: '#e53935',
}

const ZONE_LABELS_SHORT: Record<string, string> = {
  Z1: 'Z1 · Regeneration', Z2: 'Z2 · Grundlage', Z3: 'Z3 · Tempo / Marathon',
  Z4: 'Z4 · Schwelle', Z5: 'Z5 · Maximal',
}

// T-221: exported (no RTL in this repo, see the `executionSlot` note above) — planCheck used to
// match against `planned.session`, which `syncedSessionToWorkout` (Analysis.tsx) always sets to
// `typ` (e.g. "Speed", "Qualität ⭐"). Neither the rep-count regex nor the tempo keyword-match
// ever fired against a real synced session: "Speed" has no digit, "Qualität ⭐" has no
// "tempo"/"marathon-pace" substring. The actual workout text (rep counts, MP/T-Pace markers)
// lives in `vorgabe`/`struktur` — both checks now read from there instead.
export function planCheck(planned: WorkoutSession, act: ActivitySummary, classification: WorkoutClassification | null, analysis: ReturnType<typeof analyzeRun>, planMatch: PlanMatchResult | null = null, nurStrecke = false): { icon: string; text: string; color: string }[] {
  const checks: { icon: string; text: string; color: string }[] = []
  // T-307 (Desktop T-311): hat der plan-gefuehrte Abgleich die Einheit gefunden, sind die Ø-Pace-/
  // Generik-Hinweise (Strides-Zaehlung, „Durchschnitt Easy“) ueberholt — das PlanMatchPanel bewertet.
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

function WorkoutBadge({ classification }: { classification: WorkoutClassification }) {
  const { workoutType, strides, intervalBlocks, tempoBlocks } = classification

  if (workoutType === 'easy') return null

  const badgeConfig: Record<Exclude<WorkoutClassification['workoutType'], 'easy'>, { label: string; color: string }> = {
    strides:   { label: `⚡ ${strides.length} Strides`,                           color: '#FF9800' },
    intervals: { label: `🔄 ${intervalBlocks.length} Intervall-Block${intervalBlocks.length !== 1 ? 'e' : ''}`, color: '#e53935' },
    tempo:     { label: `🔥 ${Math.round(tempoBlocks.reduce((s, t) => s + t.durationSec, 0) / 60)} min Tempo`, color: '#3b82f6' },
    mixed:     { label: '🔀 Mixed Workout',                                        color: '#9C27B0' },
  }

  const cfg = badgeConfig[workoutType]

  return (
    <div style={{ background: `${cfg.color}18`, border: `1px solid ${cfg.color}44`, borderRadius: '6px', padding: '8px 10px', fontSize: '12px' }}>
      <div style={{ fontWeight: 700, color: cfg.color, marginBottom: strides.length > 0 || intervalBlocks.length > 0 || tempoBlocks.length > 0 ? '6px' : '0' }}>
        {cfg.label}
      </div>

      {strides.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {strides.map((s, i) => {
            const peakPaceSec = s.peakSpeedMs > 0 ? Math.round(1000 / s.peakSpeedMs) : 0
            return (
              <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-2)', alignItems: 'center' }}>
                <span style={{ color: '#FF9800', fontWeight: 700, minWidth: '18px' }}>#{i + 1}</span>
                <span>{s.durationSec} s</span>
                {peakPaceSec > 0 && <span style={{ color: 'var(--text-1)' }}>⚡ {formatPace(peakPaceSec)} /km</span>}
              </div>
            )
          })}
        </div>
      )}

      {intervalBlocks.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {intervalBlocks.map((b, i) => {
            const durMin = Math.floor(b.durationSec / 60)
            const durSec = b.durationSec % 60
            const durLabel = durMin > 0
              ? `${durMin}:${String(durSec).padStart(2, '0')} min`
              : `${durSec} s`
            return (
              <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-2)', alignItems: 'center' }}>
                <span style={{ color: '#e53935', fontWeight: 700, minWidth: '18px' }}>#{i + 1}</span>
                <span>{durLabel}</span>
                <span style={{ color: 'var(--text-1)', fontWeight: 600 }}>{formatPace(b.avgPaceSec)} /km</span>
                {b.avgHr && <span>♡ {b.avgHr}</span>}
              </div>
            )
          })}
        </div>
      )}

      {tempoBlocks.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {tempoBlocks.map((t, i) => (
            <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-2)', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ color: '#3b82f6', fontWeight: 700, minWidth: '18px' }}>#{i + 1}</span>
              <span>{Math.round(t.durationSec / 60)} min</span>
              <span style={{ color: 'var(--text-1)', fontWeight: 600 }}>{formatPace(t.avgPaceSec)} /km</span>
              {t.paceDeviation !== 0 && (
                <span style={{ color: Math.abs(t.paceDeviation) > 5 ? '#FFC107' : 'var(--text-2)' }}>
                  Drift: {t.paceDeviation > 0 ? '+' : ''}{t.paceDeviation}%
                </span>
              )}
              {t.distanceM != null && <span>~{(t.distanceM / 1000).toFixed(1)} km</span>}
              {t.avgHr != null && <span>♡ {Math.round(t.avgHr)}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** T-307: Plan-Ergebnis ist primaer, wenn plan-gefuehrt (auch partial/missed) oder generisch gematcht
 * (Desktop `_cached_plan_match`, T-306). */
export function showPlanMatch(match: PlanMatchResult | null): match is PlanMatchResult {
  return !!match && (match.source === 'plan' || match.matched)
}

/** T-307 (Desktop T-311): bei plan-gefundener Einheit (found/partial) ersetzt dieser Satz den Ø-Pace-Hinweis
 * (der mittelt Aufwaermen und Plan-Anteile, z.B. „passt zur Stride-Einheit“ am MP-Finish-Tag); sonst null. */
export function planMatchSentence(match: PlanMatchResult | null, planned: WorkoutStrukturDaten, paceFmt: string): string | null {
  if (!match || (match.status !== 'found' && match.status !== 'partial')) return null
  const kindLabel = PLAN_KIND_HEADER_LABELS[planned.kind] ?? `📋 ${planned.kind}`
  return `Plan-Abgleich: ${kindLabel} (${planMatchHeaderSuffix(match)}) — Ø-Pace ${paceFmt} /km mittelt Aufwärmen ` +
    'und Plan-Anteile; maßgeblich sind die Segmente der geplanten Einheit.'
}

const kmFmt = (km: number) => pyRound(km, 1).toFixed(1).replace('.', ',')
const durFmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')} min`
const deltaFmt = (d: number | null) => d == null ? '—' : `${d >= 0 ? '+' : '-'}${Math.abs(d)} s`
const SEG_FOUND = '#4CAF50', SEG_MISSED = '#FFC107'

/** T-307: Segment-Markierung (Desktop: vrect im Pace-Chart) als CSS-Balken ueber die Laufdistanz. */
function PlanSegmentBar({ match, totalKm }: { match: PlanMatchResult; totalKm: number }) {
  const total = Math.max(totalKm, ...match.segments.map(s => s.endKm))
  if (!(total > 0) || !match.segments.length) return null
  return (
    <div data-testid="plan-segment-bar" style={{ margin: '6px 0' }}>
      <div style={{ position: 'relative', height: '10px', borderRadius: '5px', background: 'var(--surface1)', overflow: 'hidden' }}>
        {match.segments.map((s, i) => (
          <div key={i} title={`km ${kmFmt(s.startKm)}–${kmFmt(s.endKm)}`} style={{
            position: 'absolute', top: 0, bottom: 0,
            left: `${(s.startKm / total) * 100}%`,
            width: `${Math.max(((s.endKm - s.startKm) / total) * 100, 0.8)}%`,
            background: s.found ? SEG_FOUND : SEG_MISSED,
          }} />
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-2)', marginTop: '2px' }}>
        <span>0 km</span><span>{kmFmt(total)} km</span>
      </div>
    </div>
  )
}

const TH = { padding: '2px 6px', fontWeight: 600 } as const
const TD = { padding: '2px 6px' } as const

// T-247/T-307: ersetzt fuer Schluesseleinheiten mit Plan-Vorgabe die generischen Kacheln aus
// WorkoutBadge -- Header je Art („🏁 MP-Finish (1×~9,0 km)“), Execution-Badge, Status (found:
// „✅ Plan-Abgleich: n/n gefunden“, partial/missed: Warnung mit schnellstem Fenster), Segment-Balken
// + Segment-Tabelle (Lage, Pace, Δ Soll, Status). Faithful port von app_ui/workout._render_plan_match.
export function PlanMatchPanel({ match, planned, totalKm }: { match: PlanMatchResult; planned: WorkoutStrukturDaten; totalKm: number }) {
  const kindLabel = PLAN_KIND_HEADER_LABELS[planned.kind] ?? `📋 ${planned.kind}`
  const badge = executionBadgeParts(match.execution)
  const statusText = planMatchStatusText(match, planned)
  const segments = match.segments ?? []
  // T-307 FL1: Begriffe per Tap (ⓘ, T-244) statt title-Tooltip — Touch hat kein Hover.
  const [helpOpen, setHelpOpen] = useState(false)
  const helpKeys = planned.kind === 'longrun_ff' ? ['MP-Finish', 'Plan-Abgleich'] : ['Plan-Abgleich']

  return (
    <div style={{ background: 'var(--surface2)', borderRadius: '6px', padding: '8px 10px', fontSize: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px', fontWeight: 700 }}>
        <span>{kindLabel} ({planMatchHeaderSuffix(match)})</span>
        <HelpToggle glossaryKey="Plan-Abgleich" open={helpOpen} onToggle={() => setHelpOpen(o => !o)} />
      </div>
      {helpOpen && helpKeys.map(k => <div key={k} className="kpi-help" style={{ marginTop: 0, marginBottom: '6px' }}>{helpText(k)}</div>)}
      {badge ? (
        <div style={{ color: badge.color, fontWeight: 600, marginBottom: '4px' }}>
          🎯 {badge.label} — {match.label}
        </div>
      ) : statusText === null && (
        <div style={{ color: 'var(--text-2)', marginBottom: '4px' }}>{match.label}</div>
      )}
      {statusText !== null && isOpenOutcome(match) ? (
        <div style={{ color: 'var(--text-2)', marginBottom: '4px' }}>{statusText}</div>
      ) : statusText !== null ? (
        <>
          <div style={{ color: SEG_MISSED, marginBottom: '4px' }}>⚠️ {statusText}</div>
          {match.ergebnisStatus === 'nicht_gelaufen' && (
            <div style={{ color: 'var(--text-2)', fontSize: '11px', marginBottom: '4px' }}>{planMatchResultText(match)}</div>
          )}
        </>
      ) : match.status === 'found' && (
        <div style={{ color: 'var(--text-2)', fontSize: '11px', marginBottom: '4px' }}>
          ✅ Plan-Abgleich: {match.foundReps}/{match.plannedReps} gefunden
        </div>
      )}
      <PlanSegmentBar match={match} totalKm={totalKm} />
      {segments.length > 0 ? (
        <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ color: 'var(--text-2)', textAlign: 'left' }}>
              <th style={{ ...TH, paddingLeft: 0 }}>#</th><th style={TH}>Lage</th><th style={TH}>Dauer</th>
              <th style={TH}>Pace</th><th style={TH}>Δ Soll</th><th style={TH}>Ø HF</th><th style={TH}>Status</th>
            </tr>
          </thead>
          <tbody>
            {segments.map((sg, i) => (
              <tr key={i} style={{ color: sg.found ? 'var(--text-1)' : 'var(--text-2)' }}>
                <td style={{ ...TD, paddingLeft: 0, fontWeight: 700 }}>{i + 1}</td>
                <td style={TD}>km {kmFmt(sg.startKm)}–{kmFmt(sg.endKm)}</td>
                <td style={TD}>{durFmt(sg.durationSec)}</td>
                <td style={TD}>{formatPace(sg.paceSec)} /km</td>
                <td style={{ ...TD, color: sg.deltaSec > 0 ? '#e53935' : '#4CAF50' }}>{deltaFmt(sg.deltaSec)}</td>
                <td style={TD}>{sg.avgHr != null ? Math.round(sg.avgHr) : '—'}</td>
                <td style={TD}>{sg.found ? '✅ gefunden' : isOpenOutcome(match) ? '— unklar' : '— verfehlt'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : match.reps.length > 0 && (
        <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ color: 'var(--text-2)', textAlign: 'left' }}>
              <th style={{ ...TH, paddingLeft: 0 }}>#</th><th style={TH}>Distanz</th><th style={TH}>Dauer</th>
              <th style={TH}>Pace</th><th style={TH}>Δ Soll</th><th style={TH}>Ø HF</th>
            </tr>
          </thead>
          <tbody>
            {match.reps.map((rep, i) => (
              <tr key={i} style={{ color: 'var(--text-1)' }}>
                <td style={{ ...TD, paddingLeft: 0, fontWeight: 700 }}>{i + 1}</td>
                <td style={TD}>{rep.distanceM != null ? `${Math.round(rep.distanceM)} m` : '—'}</td>
                <td style={TD}>{durFmt(rep.durationSec)}</td>
                <td style={TD}>{formatPace(rep.paceSec)} /km</td>
                <td style={{ ...TD, color: rep.deltaSec == null ? undefined : (rep.deltaSec > 0 ? '#e53935' : '#4CAF50') }}>{deltaFmt(rep.deltaSec)}</td>
                <td style={TD}>{rep.avgHr != null ? Math.round(rep.avgHr) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

interface RunDetailProps {
  analysis: ReturnType<typeof analyzeRun>
  act: ActivitySummary
  phase: string
  plannedSession: WorkoutSession | null
  deviation: PlanDeviation | null
  vdot: number
  onNoteSaved: () => void
  // T-156: Desktop→PWA synced notes (plan.notes), for display merge via resolveNote
  syncedNotes?: Record<string, SyncedNote>
  // T-196/D-047: Desktop-resolved test-run results (sync.json `testRuns`), read-only.
  testRuns?: Record<string, TestRunResult>
  // T-339: plan.fuel.gel_g (Desktop-Einstellung), ohne Angabe 30 g
  gelG?: number
}

export default function RunDetail({
  analysis,
  act,
  phase,
  plannedSession,
  deviation,
  vdot,
  onNoteSaved,
  syncedNotes,
  testRuns,
  gelG,
}: RunDetailProps) {
  const { streams, loadingStream, streamErr, loadStreams, lapData, loadingLaps, lapErr, loadLaps, runVdot, korrektur, classification, planMatch, plannedStruktur, streamKm } =
    useLaufAnalyse({ act, vdot, testRuns, struktur: plannedSession?.struktur_daten ?? null })
  const rundenRollen = !korrektur || korrektur.art === 'intervalle'   // Einteilung nach Intervalltempo (T-348)
  const {
    noteText, setNoteText, noteRating, setNoteRating, noteSaved, noteSaveError, canSaveNote, handleSaveNote, handleDeleteNote,
    fuelCarbs, setFuelCarbs, fuelGut, setFuelGut,
  } = useNotiz({ act, syncedNotes, onNoteSaved })

  const durationMin = act.durationSec > 0 ? Math.round(act.durationSec / 60) : null

  const usePlanMatch = showPlanMatch(planMatch)
  const planSentence = usePlanMatch && plannedStruktur ? planMatchSentence(planMatch, plannedStruktur, act.paceFmt) : null

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '14px', fontWeight: 700 }}>{korrektur ? LABEL_NAMES[korrektur.art] : analysis.verdict}</div>
          {!korrektur && <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '3px' }}>{analysis.note}</div>}
        </div>
        {!korrektur && <div style={{
          fontSize: '11px', padding: '3px 8px', borderRadius: '12px',
          background: `${analysis.zoneColor}22`, color: analysis.zoneColor, whiteSpace: 'nowrap', flexShrink: 0,
        }}>
          {analysis.zoneName}
        </div>}
      </div>

      {analysis.tempNote && (
        <div style={{ fontSize: '11px', color: '#FF9800', marginTop: '4px', lineHeight: 1.4 }}>
          {analysis.tempNote}
        </div>
      )}

      {deviation && deviation.badge !== 'frei' && (
        <div style={{
          background: `${deviation.badgeColor}12`,
          border: `1px solid ${deviation.badgeColor}33`,
          borderRadius: '6px',
          padding: '7px 10px',
          fontSize: '12px',
          marginTop: '6px',
        }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', rowGap: '2px', columnGap: '10px' }}>
            <span style={{ color: 'var(--text-2)' }}>Geplant:</span>
            <span style={{ fontWeight: 600 }}>{deviation.plannedLabel}</span>
            <span style={{ color: 'var(--text-2)' }}>Trainiert:</span>
            <span style={{ fontWeight: 600 }}>{deviation.actualType} — {deviation.actualKm} km</span>
            {deviation.kmDelta !== 0 && (
              <>
                <span style={{ color: 'var(--text-2)' }}>Abweichung:</span>
                <span style={{ fontWeight: 600, color: deviation.badgeColor }}>
                  {deviation.kmDelta > 0 ? '+' : ''}{deviation.kmDelta} km
                </span>
              </>
            )}
          </div>
          <div style={{ marginTop: '5px', fontSize: '11px', color: 'var(--text-2)', fontStyle: 'italic', lineHeight: 1.4 }}>
            Coach: &ldquo;{deviation.coachComment}&rdquo;
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px', marginTop: '6px' }}>
        <div style={{ background: 'var(--surface2)', borderRadius: '6px', padding: '6px 8px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-2)', marginBottom: '2px' }}>
            Ø Pace{act.tempC !== undefined ? ` · ${Math.round(act.tempC)}°C` : ''}
          </div>
          <div style={{ fontSize: '13px', fontWeight: 700 }}>{act.paceFmt} /km</div>
          <div style={{ fontSize: '10px', color: 'var(--text-2)' }}>
            {analysis.adjPaceSec
              ? `≈ ${Math.floor(analysis.adjPaceSec / 60)}:${String(Math.round(analysis.adjPaceSec % 60)).padStart(2, '0')} bereinigt`
              : `Abw. E-Mitte: ${analysis.devStr}`}
          </div>
        </div>
        <div style={{ background: 'var(--surface2)', borderRadius: '6px', padding: '6px 8px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-2)', marginBottom: '2px' }}>Ø Herzfrequenz</div>
          <div style={{ fontSize: '13px', fontWeight: 700 }}>{act.avgHr ? `${Math.round(act.avgHr)} bpm` : '—'}</div>
          <div style={{ fontSize: '10px', color: analysis.hrZone ? (ZONE_COLORS[analysis.hrZone] ?? 'var(--text-2)') : 'var(--text-2)' }}>
            {analysis.hrZone ? ZONE_LABELS_SHORT[analysis.hrZone] ?? analysis.hrZone : '—'}
          </div>
        </div>
        <div style={{ background: 'var(--surface2)', borderRadius: '6px', padding: '6px 8px' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-2)', marginBottom: '2px' }}>HF-Max</div>
          <div style={{ fontSize: '13px', fontWeight: 700 }}>{act.maxHr ? `${Math.round(act.maxHr)} bpm` : '—'}</div>
          <div style={{ fontSize: '10px', color: analysis.maxHrZone ? (ZONE_COLORS[analysis.maxHrZone] ?? 'var(--text-2)') : 'var(--text-2)' }}>
            {analysis.maxHrZone ? `${ZONE_LABELS_SHORT[analysis.maxHrZone] ?? analysis.maxHrZone} · ${analysis.maxHrPct}% ${analysis.hrBasis}` : '—'}
          </div>
        </div>
      </div>

      {!classification && (
        <button
          style={{ fontSize: '11px', padding: '10px 14px', minHeight: '44px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer', alignSelf: 'flex-start', display: 'flex', alignItems: 'center' }}
          onClick={loadStreams}
          disabled={loadingStream}
        >
          {loadingStream ? '⏳ Lädt…' : '📈 Workout analysieren'}
        </button>
      )}
      {streamErr && <div style={{ color: '#e53935', fontSize: '11px' }}>{streamErr}</div>}

      {korrektur && !(usePlanMatch && planMatch?.korrektur) && (
        <div style={{ fontSize: '12px', color: 'var(--text-2)' }}>Von dir korrigiert: {labelText(korrektur)}</div>
      )}

      {classification && !usePlanMatch && <WorkoutBadge classification={classification} />}

      {usePlanMatch && planMatch && plannedStruktur && (
        <PlanMatchPanel match={planMatch} planned={plannedStruktur} totalKm={streamKm || act.distanceKm} />
      )}

      {usePlanMatch && !korrektur && classification && classification.workoutType !== 'easy' && (
        <details className="plan-generic-details">
          <summary>🔎 Generische Erkennung (Zusatzinfo)</summary>
          <div style={{ marginTop: '6px' }}><WorkoutBadge classification={classification} /></div>
        </details>
      )}

      {!usePlanMatch && (() => {
        const slot = executionSlot(classification, testRuns, act, runVdot, streams)
        if (!slot) return null
        if (slot.kind === 'testRun') {
          return (
            <div style={{ marginTop: 8, fontSize: 13, color: '#3498DB', fontWeight: 600 }}>
              {'🏁'} Testlauf — {slot.text}
            </div>
          )
        }
        return (
          <div style={{ marginTop: 8, fontSize: 13, color: slot.color, fontWeight: 600 }}>
            {'🎯'} {slot.label} — {slot.detail}
          </div>
        )
      })()}

      {streams && (() => {
        const dq = dataQualityScore(streams)
        return (
          <div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-2)' }}>
            {'📶'} Datenqualität: <span style={{ color: dq.color }}>{dq.reliability}</span> ({Math.round(dq.score)}/100)
            {dq.flags.length ? ' — ' + dq.flags.join('; ') : ''}
          </div>
        )
      })()}

      {(act.workoutType ?? 0) > 1 && (
        <div style={{ background: '#FFC10722', border: '1px solid #FFC10744', borderRadius: '6px', padding: '8px 10px', fontSize: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: lapData ? '8px' : '0' }}>
            <span style={{ fontWeight: 700, color: '#FFC107' }}>🏋️ Intervallauswertung</span>
            {!lapData && (
              <button
                style={{ fontSize: '11px', padding: '10px 12px', minHeight: '44px', borderRadius: '8px', border: '1px solid #FFC107', background: 'transparent', color: '#FFC107', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                onClick={() => loadLaps(runVdot)}
                disabled={loadingLaps}
              >
                {loadingLaps ? '⏳ Lädt…' : '📊 Laps laden'}
              </button>
            )}
          </div>
          {lapErr && <div style={{ color: '#e53935', fontSize: '11px' }}>{lapErr}</div>}
          {lapData && (
            <>
              {lapData.isAutoSplit ? (
                <div style={{ color: 'var(--text-2)', fontSize: '11px' }}>
                  ℹ️ Nur automatische 1km-Splits erkannt — für Intervallauswertung bitte Lap-Taste auf der Uhr drücken.
                </div>
              ) : (
                <>
                  {rundenRollen && <div style={{ color: 'var(--text-2)', marginBottom: '6px', lineHeight: 1.5 }}>
                    {lapData.wuNote} · {lapData.cdNote}<br />{lapData.rvNote}
                  </div>}
                  {lapData.nIntervals > 0 && rundenRollen && (
                    <div style={{ borderTop: '1px solid #FFC10733', paddingTop: '6px' }}>
                      <div style={{ fontSize: '10px', color: 'var(--text-2)', marginBottom: '4px', fontWeight: 600 }}>
                        {lapData.nIntervals} INTERVALLE · ZIEL {lapData.iPaceTarget} /km
                      </div>
                      {lapData.intervals.map((iv, i) => (
                        <div key={i} style={{ lineHeight: 1.6, color: iv.dev <= 6 ? '#4CAF50' : iv.dev > 15 ? '#e53935' : '#FFC107' }}>
                          #{i + 1} {iv.verdict}{iv.hrStr}
                        </div>
                      ))}
                    </div>
                  )}
                  {lapData.laps.length > 0 && (
                    <div style={{ marginTop: '8px', borderTop: '1px solid #FFC10733', paddingTop: '6px' }}>
                      <div style={{ fontSize: '10px', color: 'var(--text-2)', marginBottom: '4px', fontWeight: 600 }}>ALLE LAPS</div>
                      {lapData.laps.map((lp, i) => {
                        const roleColor: Record<string, string> = { warmup: '#42A5F5', interval: '#e53935', recovery: '#4CAF50', cooldown: '#42A5F5', easy: 'var(--text-2)' }
                        return (
                          <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-2)', alignItems: 'center', lineHeight: 1.7 }}>
                            <span style={{ color: roleColor[lp.role] ?? 'var(--text-2)', minWidth: '18px', fontWeight: 600 }}>#{lp.idx}</span>
                            {rundenRollen && <span style={{ color: roleColor[lp.role], fontSize: '10px', minWidth: '56px' }}>{lp.role}</span>}
                            <span style={{ color: 'var(--text-1)', fontWeight: lp.role === 'interval' ? 700 : 400 }}>{lp.paceFmt}</span>
                            <span>{lp.distKm} km</span>
                            {lp.avgHr && <span>♡ {Math.round(lp.avgHr)}</span>}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {plannedSession && (() => {
        const checks = planCheck(plannedSession, act, classification, analysis, planMatch, !!korrektur)
        if (checks.length === 0) return null
        return (
          <div style={{ background: 'var(--surface2)', borderRadius: '6px', padding: '8px 10px', fontSize: '12px' }}>
            <div style={{ fontWeight: 700, marginBottom: '4px', fontSize: '11px', color: 'var(--text-2)' }}>
              PLAN-CHECK · {plannedSession.vorgabe}
            </div>
            {checks.map((c, i) => (
              <div key={i} style={{ color: c.color, lineHeight: 1.6 }}>{c.icon} {c.text}</div>
            ))}
          </div>
        )
      })()}

      <div style={{ fontSize: '11px', color: 'var(--text-2)', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <span>Phase: {phase}</span>
        {act.distanceKm > 0 && <span>{act.distanceKm} km</span>}
        {durationMin && <span>{durationMin} min</span>}
        {act.elevationM > 0 && <span>↑ {act.elevationM} m</span>}
      </div>

      {planSentence ? (
        <div style={{ fontSize: '12px', color: 'var(--text-2)', fontStyle: 'italic' }}>
          💬 {planSentence}
        </div>
      ) : !korrektur && analysis.hrNote && !analysis.strideDetected && (
        <div style={{ fontSize: '12px', color: 'var(--text-2)', fontStyle: 'italic' }}>
          💬 {analysis.hrNote}
        </div>
      )}

      <div style={{ background: 'var(--surface2)', borderRadius: '6px', padding: '10px' }}>
        <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-2)', marginBottom: '8px', letterSpacing: '0.04em' }}>
          📝 NOTIZ & BEFINDEN
        </div>
        <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
          {[1, 2, 3, 4, 5].map(star => (
            <button
              key={star}
              onClick={() => setNoteRating(prev => prev === star ? 0 : star)}
              style={{
                fontSize: '20px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '0',
                lineHeight: 1,
                opacity: star <= noteRating ? 1 : 0.25,
              }}
              aria-label={`Befinden: ${star} von 5`}
            >
              ⭐
            </button>
          ))}
        </div>
        <textarea
          value={noteText}
          onChange={e => setNoteText(e.target.value)}
          placeholder="Wie war das Training? Besonderheiten, Müdigkeit, Stimmung…"
          rows={3}
          style={{
            width: '100%',
            fontSize: '13px',
            padding: '8px',
            borderRadius: '6px',
            border: '1px solid var(--border)',
            background: 'var(--surface1)',
            color: 'var(--text-1)',
            resize: 'vertical',
            boxSizing: 'border-box',
          }}
        />
        {canLogFuel(act.durationSec) && (
          <FuelLogInput carbs={fuelCarbs} gut={fuelGut} gelG={gelSize(gelG)}
            onCarbs={setFuelCarbs} onGut={setFuelGut}
            onClear={() => { setFuelCarbs(null); setFuelGut(null) }} />
        )}
        <div style={{ display: 'flex', gap: '8px', marginTop: '8px', alignItems: 'center' }}>
          <button
            onClick={handleSaveNote}
            disabled={!canSaveNote}
            style={{
              fontSize: '12px',
              padding: '5px 14px',
              borderRadius: '8px',
              border: 'none',
              background: 'var(--accent)',
              color: '#fff',
              cursor: canSaveNote ? 'pointer' : 'not-allowed',
              opacity: canSaveNote ? 1 : 0.5,
            }}
          >
            Speichern
          </button>
          {noteSaved && (
            <button
              onClick={handleDeleteNote}
              style={{
                fontSize: '12px',
                padding: '5px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'transparent',
                color: 'var(--text-2)',
                cursor: 'pointer',
              }}
            >
              Löschen
            </button>
          )}
          {noteSaved && (
            <span style={{ fontSize: '11px', color: '#4CAF50', marginLeft: '4px' }}>
              ✓ Gespeichert {new Date(noteSaved.savedAt).toLocaleDateString('de-DE', { day: '2-digit', month: 'short' })}
            </span>
          )}
        </div>
        {noteSaveError && (
          <div style={{ fontSize: '11px', color: '#e53935', marginTop: '6px' }}>
            ⚠️ {noteSaveError}
          </div>
        )}
      </div>
    </>
  )
}
