// Inhalt: Korrektur einer Einheit durch den Nutzer — Regeln und Wirkung (reine Funktionen, T-348).
// Einstieg: normalizeLabel, mergeLabels, labelsFromMutations, activeLabel (Einträge);
//   applyLabelToCls (Erkennung); notATestIds, withoutLabelledTests (Testläufe); LABEL_NAMES (Anzeige).
// Der Plan-Abgleich mit Korrektur steht in planMatch.matchWithLabel, Speicher und Warteschlange in ../runLabels.
// Parität: Zwilling von coach_labels.py (Python = Referenz), Golden `run_labels` in twin_goldens.json.
// Regeln: importiert nur ../pyRound und Typen aus ./classify.

import { pyRound, pyRoundHalfEven } from '../pyRound'
import type { IntervalBlock, TempoBlock, WorkoutClassification, WorkoutStrideSegment } from './classify'

export type LabelArt = 'locker' | 'strides' | 'intervalle' | 'schwelle' | 'marathontempo' | 'test'

export const LABEL_NAMES: Record<LabelArt, string> = {
  locker:        'Lockerer Lauf',
  strides:       'Strides',
  intervalle:    'Intervalle',
  schwelle:      'Schwelle',
  marathontempo: 'Marathontempo',
  test:          'Testlauf',
}
export const LABEL_KINDS = Object.keys(LABEL_NAMES) as LabelArt[]
export const LABEL_COUNT_KINDS: readonly LabelArt[] = ['strides', 'intervalle', 'schwelle', 'marathontempo']
export const LABEL_MAX_COUNT = 99

/** art null = „Automatik verwenden“; bleibt als Eintrag stehen, damit die Rücknahme das andere Gerät erreicht. */
export interface RunLabel { art: LabelArt | null; anzahl?: number; ts: string }
export type ActiveLabel = RunLabel & { art: LabelArt }
export type RunLabels = Record<string, RunLabel>
export type Korrektur = { art: LabelArt; anzahl?: number }

/** Eintrag der Warteschlange `runLabelMutations` in sync.json. */
export interface RunLabelMutation extends RunLabel { type: 'set'; activity_id: number }

const ISO_MIT_ZONE = /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/

export function labelMs(ts: unknown): number | null {
  if (typeof ts !== 'string' || !ISO_MIT_ZONE.test(ts)) return null
  const ms = Date.parse(ts)
  return Number.isNaN(ms) ? null : ms
}

/** Geprüfter Eintrag; null, wenn Art, Anzahl oder Zeitstempel ungültig sind. */
export function normalizeLabel(raw: unknown): RunLabel | null {
  if (typeof raw !== 'object' || raw === null || !('art' in raw)) return null
  const r = raw as { art: unknown; anzahl?: unknown; ts?: unknown }
  const ms = labelMs(r.ts)
  if (ms === null || !(r.art === null || LABEL_KINDS.includes(r.art as LabelArt))) return null
  const art = r.art as LabelArt | null
  const out: RunLabel = { art, ts: new Date(ms).toISOString() }
  if (art === null || !LABEL_COUNT_KINDS.includes(art) || r.anzahl === null || r.anzahl === undefined) return out
  const n = r.anzahl
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > LABEL_MAX_COUNT) return null
  return { ...out, anzahl: n }
}

/** true, wenn a gegen b gewinnt: neuerer Zeitstempel, bei Gleichstand eine feste Ordnung. */
function gewinnt(a: RunLabel, b: RunLabel): boolean {
  const ma = labelMs(a.ts) ?? 0, mb = labelMs(b.ts) ?? 0
  if (ma !== mb) return ma > mb
  const ka = a.art ?? '', kb = b.art ?? ''
  if (ka !== kb) return ka > kb
  return (a.anzahl ?? 0) > (b.anzahl ?? 0)
}

/** Stände zusammenführen: je Aktivität gewinnt der neuere Zeitstempel, unabhängig von der Reihenfolge. */
export function mergeLabels(...maps: unknown[]): RunLabels {
  const out: RunLabels = {}
  for (const m of maps) {
    if (typeof m !== 'object' || m === null || Array.isArray(m)) continue
    for (const [id, raw] of Object.entries(m)) {
      const label = /^\d+$/.test(id) ? normalizeLabel(raw) : null
      if (label && (!out[id] || gewinnt(label, out[id]))) out[id] = label
    }
  }
  return out
}

/** Warteschlange -> Stand; ungültige Einträge entfallen. */
export function labelsFromMutations(queue: unknown): RunLabels {
  if (!Array.isArray(queue)) return {}
  return mergeLabels(...queue
    .filter((m): m is { activity_id: unknown } => typeof m === 'object' && m !== null)
    .map(m => ({ [String(m.activity_id)]: m })))
}

/** Wirksame Korrektur; null ohne Eintrag oder bei „Automatik verwenden“. */
export function activeLabel(labels: RunLabels | null | undefined, id: number | string): ActiveLabel | null {
  const label = labels?.[String(id)]
  return label?.art ? label as ActiveLabel : null
}

/** „Intervalle, 6 Belastungen“ bzw. „Lockerer Lauf“. */
export function labelText(label: Korrektur): string {
  const n = label.anzahl
  return LABEL_NAMES[label.art] + (n ? `, ${n} ${n === 1 ? 'Belastung' : 'Belastungen'}` : '')
}

export const korrekturVon = (l: Korrektur): Korrektur =>
  l.anzahl === undefined ? { art: l.art } : { art: l.art, anzahl: l.anzahl }

// ── Wirkung auf die Erkennung ────────────────────────────────────────────────

/** n Belastungen mit der ähnlichsten Dauer (bei Gleichstand die längeren), zeitlich sortiert. */
function mostUniform<T extends { startSec: number; durationSec: number }>(items: T[], n: number | undefined): T[] {
  if (!n || n >= items.length) return items
  const order = [...items].sort((a, b) => a.durationSec - b.durationSec || a.startSec - b.startSec)
  let best = order.slice(0, n), ratio = Infinity
  for (let i = 0; i + n <= order.length; i++) {
    const w = order.slice(i, i + n)
    const r = w[n - 1].durationSec / Math.max(w[0].durationSec, 1)
    if (r < ratio || (r === ratio && w[0].durationSec > best[0].durationSec)) { best = w; ratio = r }
  }
  return [...best].sort((a, b) => a.startSec - b.startSec)
}

const asInterval = (b: IntervalBlock | TempoBlock, zone: IntervalBlock['zone']): IntervalBlock => ({
  startSec: b.startSec, durationSec: b.durationSec, avgPaceSec: b.avgPaceSec, avgHr: b.avgHr ?? null,
  distanceM: b.distanceM ?? null, zone,
})

const strideAsInterval = (s: WorkoutStrideSegment): IntervalBlock => ({
  startSec: s.startSec, durationSec: s.durationSec, avgPaceSec: pyRoundHalfEven(1000 / s.avgSpeedMs), avgHr: null,
  distanceM: s.distanceM ?? null, zone: 'I',
})

const asStride = (b: IntervalBlock): WorkoutStrideSegment => {
  const v = pyRound(1000 / b.avgPaceSec, 2)
  return { startSec: b.startSec, durationSec: b.durationSec, peakSpeedMs: v, avgSpeedMs: v, distanceM: b.distanceM ?? null }
}

/**
 * Erkennung mit der Korrektur: Art gesetzt, erkannte Belastungen umgeordnet. Es werden nie Belastungen
 * erfunden; ist die Anzahl kleiner als die erkannten, bleiben die in der Dauer ähnlichsten.
 */
export function applyLabelToCls<T extends WorkoutClassification | null>(cls: T, label: RunLabel | null | undefined): T {
  if (!cls || !label?.art) return cls
  const { art, anzahl } = label
  const blocks = [...cls.intervalBlocks, ...cls.tempoBlocks].sort((a, b) => a.startSec - b.startSec)
  const out: WorkoutClassification = {
    ...cls, workoutType: 'easy', strides: [], intervalBlocks: [], tempoBlocks: [],
    korrektur: korrekturVon({ art, anzahl }),
  }
  if (art === 'strides') {
    const found = cls.strides.length ? cls.strides : cls.intervalBlocks.filter(b => b.avgPaceSec).map(asStride)
    Object.assign(out, { workoutType: 'strides', strides: mostUniform(found, anzahl) })
  } else if (art === 'intervalle') {
    const found = blocks.length
      ? blocks.map(b => asInterval(b, 'I'))
      : cls.strides.filter(s => s.avgSpeedMs).map(strideAsInterval)
    Object.assign(out, { workoutType: 'intervals', intervalBlocks: mostUniform(found, anzahl) })
  } else if (art !== 'locker') {
    const zone = art === 'schwelle' ? 'T' : art === 'marathontempo' ? 'M' : undefined
    const tempo: TempoBlock[] = blocks.map(b => ({
      ...asInterval(b, zone ?? b.zone), paceDeviation: (b as Partial<TempoBlock>).paceDeviation || 0,
    }))
    Object.assign(out, { workoutType: 'tempo', tempoBlocks: mostUniform(tempo, art === 'test' ? 1 : anzahl) })
  }
  return out as T
}

/** Je-Lauf-Werte (Strides, Belastungen) ohne Läufe, denen der Nutzer eine andere Art gegeben hat. */
export function withoutOtherKinds<T>(byId: Record<string, T> | null, labels: RunLabels, kinds: readonly LabelArt[]): Record<string, T> | null {
  const passt = (id: string) => { const l = activeLabel(labels, id); return !l || kinds.includes(l.art) }
  if (!byId || Object.keys(byId).every(passt)) return byId
  return Object.fromEntries(Object.entries(byId).filter(([id]) => passt(id)))
}

// ── Testläufe ────────────────────────────────────────────────────────────────

/** IDs der Aktivitäten, die der Nutzer als etwas anderes als einen Testlauf gekennzeichnet hat. */
export function notATestIds(labels: RunLabels): Set<string> {
  return new Set(Object.keys(labels).filter(id => (activeLabel(labels, id)?.art ?? 'test') !== 'test'))
}

/** testRuns aus sync.json ohne diese Läufe (der Desktop behält sie, damit die Rücknahme möglich bleibt). */
export function withoutLabelledTests<T>(
  testRuns: Record<string, T> | undefined, labels: RunLabels,
): Record<string, T> | undefined {
  const ids = notATestIds(labels)
  if (!testRuns || !ids.size) return testRuns
  return Object.fromEntries(Object.entries(testRuns).filter(([id]) => !ids.has(id)))
}
