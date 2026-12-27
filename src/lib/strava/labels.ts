// Inhalt: Korrektur einer Einheit durch den Nutzer — Regeln und Wirkung (reine Funktionen, T-348).
// Einstieg: normalizeLabel, mergeLabels, labelsFromMutations, activeLabel (Einträge);
//   applyLabelToCls, isRemoved (Erkennung); notATestIds, withoutLabelledTests (Testläufe); LABEL_NAMES (Anzeige).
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
type Grenzen = Partial<Record<'laenge_m' | 'laenge_s', readonly [number, number]>>
/** Plausible Länge je Belastung (von, bis); fängt Tippfehler ab, gibt keine Längen vor. */
export const LABEL_LENGTH_LIMITS: Partial<Record<LabelArt, Grenzen>> = {
  strides:       { laenge_m: [30, 400],     laenge_s: [5, 120] },
  intervalle:    { laenge_m: [100, 10000],  laenge_s: [20, 3600] },
  schwelle:      { laenge_m: [400, 45000],  laenge_s: [120, 14400] },
  marathontempo: { laenge_m: [400, 45000],  laenge_s: [120, 14400] },
  test:          { laenge_m: [1000, 45000] },
}
const LABEL_MAX_SEC = 86400          // entfernter Block: Start und Dauer höchstens ein Tag
const REMOVED_MIN_OVERLAP = 0.25     // Anteil eines Blocks, ab dem er als entfernt gilt

/** Vom Nutzer entfernter Block, Sekunden ab Start des Laufs. */
export interface OhneBlock { start: number; dauer: number }
/** Freiwillige Angaben, Feldnamen wie in sync.json; höchstens eine der beiden Längen. */
export interface LabelAngaben { anzahl?: number; laenge_m?: number; laenge_s?: number; ohne?: OhneBlock[] }

/** art null = „Automatik verwenden“; bleibt als Eintrag stehen, damit die Rücknahme das andere Gerät erreicht. */
export interface RunLabel extends LabelAngaben { art: LabelArt | null; ts: string }
export type ActiveLabel = RunLabel & { art: LabelArt }
export type RunLabels = Record<string, RunLabel>
export type Korrektur = LabelAngaben & { art: LabelArt }

/** Eintrag der Warteschlange `runLabelMutations` in sync.json. */
export interface RunLabelMutation extends RunLabel { type: 'set'; activity_id: number }

const ISO_MIT_ZONE = /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/

export function labelMs(ts: unknown): number | null {
  if (typeof ts !== 'string' || !ISO_MIT_ZONE.test(ts)) return null
  const ms = Date.parse(ts)
  return Number.isNaN(ms) ? null : ms
}

const ganz = (x: unknown, lo: number, hi: number): number | null =>
  typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi ? x : null

/** Geprüft, sortiert und ohne Doppelte; null, wenn etwas ungültig ist. */
function ohneBloecke(raw: unknown): OhneBlock[] | null {
  if (!Array.isArray(raw) || raw.length > LABEL_MAX_COUNT) return null
  const out = new Map<string, OhneBlock>()
  for (const b of raw as (Partial<Record<keyof OhneBlock, unknown>> | null)[]) {
    const start = ganz(b?.start, 0, LABEL_MAX_SEC), dauer = ganz(b?.dauer, 1, LABEL_MAX_SEC)
    if (start === null || dauer === null) return null
    out.set(`${start}|${dauer}`, { start, dauer })
  }
  return [...out.values()].sort((a, b) => a.start - b.start || a.dauer - b.dauer)
}

/**
 * Geprüfter Eintrag; null, wenn ein für die Art zählendes Feld oder der Zeitstempel ungültig ist. Felder ohne
 * Bedeutung für die Art entfallen (Anzahl/Länge/Blöcke bei „locker“ und „Automatik“).
 */
export function normalizeLabel(raw: unknown): RunLabel | null {
  if (typeof raw !== 'object' || raw === null || !('art' in raw)) return null
  const r = raw as Partial<Record<keyof RunLabel, unknown>>
  const ms = labelMs(r.ts)
  if (ms === null || !(r.art === null || LABEL_KINDS.includes(r.art as LabelArt))) return null
  const art = r.art as LabelArt | null
  const out: RunLabel = { art, ts: new Date(ms).toISOString() }
  if (art === null) return out
  if (LABEL_COUNT_KINDS.includes(art) && r.anzahl != null) {
    const n = ganz(r.anzahl, 1, LABEL_MAX_COUNT)
    if (n === null) return null
    out.anzahl = n
  }
  const grenzen = LABEL_LENGTH_LIMITS[art]
  if (!grenzen) return out
  const angegeben = (['laenge_m', 'laenge_s'] as const).filter(k => r[k] != null)
  if (angegeben.length > 1) return null
  for (const k of angegeben) {
    const g = grenzen[k], x = g ? ganz(r[k], g[0], g[1]) : null
    if (x === null) return null
    out[k] = x
  }
  if (r.ohne != null) {
    const ohne = ohneBloecke(r.ohne)
    if (!ohne) return null
    if (ohne.length) out.ohne = ohne
  }
  return out
}

const rang = (l: RunLabel): number[] =>
  [l.anzahl ?? 0, l.laenge_m ?? 0, l.laenge_s ?? 0, ...(l.ohne ?? []).flatMap(b => [b.start, b.dauer])]

/** true, wenn a gegen b gewinnt: neuerer Zeitstempel, bei Gleichstand eine feste Ordnung. */
function gewinnt(a: RunLabel, b: RunLabel): boolean {
  const ma = labelMs(a.ts) ?? 0, mb = labelMs(b.ts) ?? 0
  if (ma !== mb) return ma > mb
  const ka = a.art ?? '', kb = b.art ?? ''
  if (ka !== kb) return ka > kb
  const ra = rang(a), rb = rang(b)
  for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
    const x = ra[i] ?? -1, y = rb[i] ?? -1
    if (x !== y) return x > y
  }
  return false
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

/** „Intervalle, 6 Belastungen à 800 m, 1 Block entfernt“ bzw. „Lockerer Lauf“. */
export function labelText({ art, anzahl: n, laenge_m: m, laenge_s: s, ohne }: Korrektur): string {
  const laenge = m ? `${m} m` : s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : ''
  const teile = [LABEL_NAMES[art]]
  if (n) teile.push(`${n} ${n === 1 ? 'Belastung' : 'Belastungen'}${laenge && ` à ${laenge}`}`)
  else if (laenge) teile.push(art === 'test' ? laenge : `je ${laenge}`)
  if (ohne?.length) teile.push(`${ohne.length} ${ohne.length === 1 ? 'Block' : 'Blöcke'} entfernt`)
  return teile.join(', ')
}

/** Angaben des Nutzers ohne Zeitstempel. */
export const korrekturVon = ({ art, anzahl, laenge_m, laenge_s, ohne }: Korrektur): Korrektur => ({
  art, ...(anzahl !== undefined && { anzahl }), ...(laenge_m !== undefined && { laenge_m }),
  ...(laenge_s !== undefined && { laenge_s }), ...(ohne && { ohne }),
})

/** true, wenn der Block (Sekunden) zu mindestens REMOVED_MIN_OVERLAP in einem entfernten Block liegt. */
export const isRemoved = (start: number, dauer: number, ohne: readonly OhneBlock[] | undefined): boolean =>
  (ohne ?? []).some(r => Math.min(start + dauer, r.start + r.dauer) - Math.max(start, r.start)
    >= REMOVED_MIN_OVERLAP * Math.max(dauer, 1))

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
 * erfunden; ist die Anzahl kleiner als die erkannten, bleiben die in der Dauer ähnlichsten. Entfernte Blöcke
 * entfallen zuerst. gesucht: Ergebnis von planMatch.findLabelledBlocks; gilt bei angegebener Länge oder wenn es
 * mehr Belastungen enthält.
 */
export function applyLabelToCls<T extends WorkoutClassification | null>(
  cls: T, label: RunLabel | null | undefined, gesucht: IntervalBlock[] | null = null,
): T {
  if (!cls || !label?.art) return cls
  const { art, anzahl } = label
  const bleibt = (b: { startSec: number; durationSec: number }) => !isRemoved(b.startSec, b.durationSec, label.ohne)
  let strides = cls.strides.filter(bleibt), interval = cls.intervalBlocks.filter(bleibt)
  let blocks: (IntervalBlock | TempoBlock)[] = [...interval, ...cls.tempoBlocks.filter(bleibt)].sort((a, b) => a.startSec - b.startSec)
  const da = art === 'strides' ? (strides.length || interval.length)
    : Math.min(blocks.length || strides.length, art === 'test' ? 1 : LABEL_MAX_COUNT)
  if (gesucht?.length && (label.laenge_m || label.laenge_s || gesucht.length > da)) {
    strides = []; interval = gesucht; blocks = gesucht
  }
  const out: WorkoutClassification = {
    ...cls, workoutType: 'easy', strides: [], intervalBlocks: [], tempoBlocks: [],
    korrektur: korrekturVon({ ...label, art }),
  }
  if (art === 'strides') {
    const found = strides.length ? strides : interval.filter(b => b.avgPaceSec).map(asStride)
    Object.assign(out, { workoutType: 'strides', strides: mostUniform(found, anzahl) })
  } else if (art === 'intervalle') {
    const found = blocks.length
      ? blocks.map(b => asInterval(b, 'I'))
      : strides.filter(s => s.avgSpeedMs).map(strideAsInterval)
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

const montag = (tag: string): number => {
  const d = new Date(`${tag.slice(0, 10)}T00:00:00Z`)
  return d.getTime() - (d.getUTCDay() + 6) % 7 * 86_400_000
}

/**
 * testRuns aus sync.json, wie sie mit den Korrekturen gelten (Python coach.effective_tests): anders gekennzeichnete
 * Läufe entfallen (der Desktop behält sie, damit die Rücknahme möglich bleibt). `korrektur` nennt die Korrekturen, von
 * denen ein Ergebnis abhängt: {id: ts} = genau diese Markierung als Test, {id: null} = Lauf ist kein Test. Nur solange
 * alle bestehen, gilt es und verdeckt die automatischen Einträge derselben Woche.
 */
export function withoutLabelledTests<T>(
  testRuns: Record<string, T> | undefined, labels: RunLabels,
): Record<string, T> | undefined {
  const ids = notATestIds(labels)
  const infos = (t: T) => (t ?? {}) as { korrektur?: Record<string, string | null>; date?: string }
  const haelt = ([id, ts]: [string, string | null]) => {
    const l = activeLabel(labels, id)
    return ts === null ? ids.has(id) : l?.art === 'test' && labels[id].ts === ts
  }
  const alle = Object.entries(testRuns ?? {})
  const gueltig = alle.filter(([id, t]) => !ids.has(id) && Object.entries(infos(t).korrektur ?? {}).every(haelt))
  const wochen = new Set(gueltig.flatMap(([, t]) => infos(t).korrektur && infos(t).date ? [montag(infos(t).date!)] : []))
  const rest = gueltig.filter(([id, t]) => id === 'race' || infos(t).korrektur || !infos(t).date || !wochen.has(montag(infos(t).date!)))
  return testRuns && rest.length < alle.length ? Object.fromEntries(rest) : testRuns
}
