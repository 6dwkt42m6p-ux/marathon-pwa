// Inhalt: Eigenstaendige Stride-Suche ueber das Umfeld, ohne VDOT (T-344).
// Zweck: kurze Tempospitzen gegen den Median der +-90 s; ohne Plan nur Serien ab 3, mit Plan hoechstens
//   plannedN Stueck (die gleichmaessigsten).
// Einstieg: findStrides, strideGroups, secondGrid (auch von classify genutzt).
// Paritaet: Zwilling von streams_strides.py (Python = Referenz); Gate: parity.test.ts.
// Regeln: nur Verhaeltnisse und Zeiten (T-011); importiert nur ../pyRound.
import { pyRound } from '../pyRound'

export const STRIDE_ENTER = 1.17           // Spitze: >= 1,17 x Median des Umfelds
export const STRIDE_EXIT = 1.12            // Anfang/Ende: unter 1,12 x Median
export const STRIDE_MIN_S = 8
export const STRIDE_MAX_S = 50
export const STRIDE_SMOOTH_S = 2           // halbes Glaettungsfenster (5 s)
export const STRIDE_MEDIAN_S = 90          // halbes Umfeld-Fenster
export const STRIDE_MEDIAN_STEP_S = 5
export const STRIDE_MEDIAN_MIN_N = 30
export const STRIDE_MOVING_MS = 1.8        // darunter Gehen/Stehen, zaehlt nicht ins Umfeld
export const STRIDE_FRAGMENT_GAP_S = 10    // kuerzere Luecke = dasselbe Stueck
export const STRIDE_SERIES_GAP_S = 180
export const STRIDE_SERIES_MIN = 3
export const STRIDE_OUTLIER_FRAC = 0.5     // Dauer bzw. Ueberhoehung < halber Serien-Median = kein Stride
const SAMPLE_GAP_S = 10                    // groessere Luecke im Stream = Pause
const MAX_COMBINATIONS = 20000

export interface StrideSpan {
  startS: number; endS: number; durS: number; avgV: number; peakV: number; rise: number
}

/** Python `second_grid`: Geschwindigkeit je Sekunde ab time[0]; Luecken > 10 s und ungueltige Werte = 0. */
export function secondGrid(time: number[], velocity: (number | null)[]): number[] {
  if (time.length < 2 || time.length !== velocity.length) return []
  const t0 = time[0]
  const grid: number[] = new Array(Math.trunc(time[time.length - 1] - t0) + 1).fill(0)
  velocity.forEach((v, k) => {
    const a = Math.trunc(time[k] - t0)
    const b = k + 1 < time.length ? Math.trunc(time[k + 1] - t0) : a + 1
    if (b - a > SAMPLE_GAP_S || v === null || v === undefined || Number.isNaN(v) || v < 0) return
    for (let i = a; i < Math.min(b, grid.length); i++) grid[i] = v
  })
  return grid
}

function smooth(grid: number[], half: number): number[] {
  const pre = [0]
  for (const v of grid) pre.push(pre[pre.length - 1] + v)
  const n = grid.length
  return grid.map((_, i) => {
    const lo = Math.max(0, i - half), hi = Math.min(n, i + half + 1)
    return (pre[hi] - pre[lo]) / (hi - lo)
  })
}

/** Median der bewegten Sekunden im Umfeld +-90 s; ohne genug Daten unendlich (nichts zaehlt). */
function surroundMedian(grid: number[]): number[] {
  const n = grid.length
  const out: number[] = new Array(n).fill(Infinity)
  const puffer = new Float64Array(2 * STRIDE_MEDIAN_S + 1)  // sortiert ohne Vergleichsfunktion, um ein Vielfaches schneller
  for (let i = 0; i < n; i += STRIDE_MEDIAN_STEP_S) {
    let k = 0
    const ende = Math.min(n, i + STRIDE_MEDIAN_S + 1)
    for (let j = Math.max(0, i - STRIDE_MEDIAN_S); j < ende; j++) if (grid[j] > STRIDE_MOVING_MS) puffer[k++] = grid[j]
    const w = puffer.subarray(0, k).sort()
    if (w.length > STRIDE_MEDIAN_MIN_N) out.fill(w[w.length >> 1], i, Math.min(n, i + STRIDE_MEDIAN_STEP_S))
  }
  return out
}

/** [start, ende] aller Stuecke mit Spitze >= ENTER; Grenzen an EXIT, Bruchstuecke vereint. */
function spans(sm: number[], med: number[]): [number, number][] {
  const out: [number, number][] = []
  const n = sm.length
  let i = 0
  while (i < n) {
    if (sm[i] < med[i] * STRIDE_ENTER) { i++; continue }
    let a = i
    while (a > 0 && sm[a - 1] >= med[a - 1] * STRIDE_EXIT) a--
    let b = i
    while (b < n && sm[b] >= med[b] * STRIDE_EXIT) b++
    const last = out[out.length - 1]
    if (last && a - last[1] < STRIDE_FRAGMENT_GAP_S) last[1] = b
    else out.push([a, b])
    i = b
  }
  return out
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Python `stride_groups`: chronologische Eintraege in Gruppen mit Abstand (Ende -> Start) < maxGapS. */
export function strideGroups<T extends { startS: number; endS: number }>(strides: T[], maxGapS = STRIDE_SERIES_GAP_S): T[][] {
  const out: T[][] = []
  for (const c of strides) {
    const last = out[out.length - 1]
    if (last && c.startS - last[last.length - 1].endS < maxGapS) last.push(c)
    else out.push([c])
  }
  return out
}

/** Eintraege mit mindestens halber Dauer und halber Ueberhoehung des Medians von `ref`. */
function withoutOutliers(group: StrideSpan[], ref: StrideSpan[]): StrideSpan[] {
  const dur = median(ref.map(c => c.durS)) * STRIDE_OUTLIER_FRAC
  const rise = median(ref.map(c => c.rise)) * STRIDE_OUTLIER_FRAC
  return group.filter(c => c.durS >= dur && c.rise >= rise)
}

function spread(values: number[]): number {
  if (values.length < 2) return 0
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  return mean ? Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length) / mean : 0
}

function comb(n: number, k: number): number {
  let r = 1
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i
  return Math.round(r)
}

/** Die n Eintraege mit der kleinsten Streuung von Dauer + Abstand (Gleichstand: staerkere Spitzen). */
function mostUniform(cands: StrideSpan[], n: number): StrideSpan[] {
  if (cands.length <= n) return cands
  let pool = [...cands].sort((a, b) => b.rise - a.rise)
  let size = pool.length
  while (size > n && comb(size, n) > MAX_COMBINATIONS) size--
  pool = pool.slice(0, size).sort((a, b) => a.startS - b.startS)

  let best: StrideSpan[] = []
  let bestSpread = Infinity, bestRise = -Infinity
  const sel: StrideSpan[] = []
  const walk = (from: number) => {   // Reihenfolge wie itertools.combinations; erstes Minimum gewinnt
    if (sel.length === n) {
      const gaps = sel.slice(1).map((c, i) => c.startS - sel[i].endS)
      const s = pyRound(spread(sel.map(c => c.durS)) + spread(gaps), 3)
      const rise = sel.reduce((a, c) => a + c.rise, 0)
      if (s < bestSpread || (s === bestSpread && rise > bestRise)) { best = [...sel]; bestSpread = s; bestRise = rise }
      return
    }
    for (let i = from; i <= pool.length - (n - sel.length); i++) {
      sel.push(pool[i]); walk(i + 1); sel.pop()
    }
  }
  walk(0)
  return best
}

/**
 * Zwilling von streams_strides.find_strides: chronologisch, in Stream-Zeit. Ohne Plan (plannedN null)
 * nur Serien ab STRIDE_SERIES_MIN, Ausreisser entfallen; mit Plan hoechstens plannedN, auch einzeln.
 */
export function findStrides(
  time: number[] | null | undefined,
  velocity: (number | null)[] | null | undefined,
  plannedN: number | null = null,
): StrideSpan[] {
  const grid = secondGrid(time ?? [], velocity ?? [])
  if (!grid.length) return []
  const sm = smooth(grid, STRIDE_SMOOTH_S), med = surroundMedian(grid)
  const t0 = (time as number[])[0]
  const cands: StrideSpan[] = []
  for (const [a, b] of spans(sm, med)) {
    if (b - a < STRIDE_MIN_S || b - a > STRIDE_MAX_S) continue
    let sum = 0, peak = -Infinity, rise = -Infinity
    for (let i = a; i < b; i++) {
      sum += sm[i]
      peak = Math.max(peak, sm[i])
      rise = Math.max(rise, sm[i] / med[i])
    }
    cands.push({ startS: t0 + a, endS: t0 + b, durS: b - a, avgV: sum / (b - a), peakV: peak, rise: rise - 1 })
  }
  if (plannedN !== null) {
    if (plannedN <= 0 || !cands.length) return []
    const top = [...cands].sort((a, b) => b.rise - a.rise).slice(0, plannedN)
    return mostUniform(withoutOutliers(cands, top), plannedN)
  }
  const out: StrideSpan[] = []
  for (const group of strideGroups(cands)) {
    if (group.length < STRIDE_SERIES_MIN) continue
    const kept = withoutOutliers(group, group)
    if (kept.length >= STRIDE_SERIES_MIN) out.push(...kept)
  }
  return out
}
