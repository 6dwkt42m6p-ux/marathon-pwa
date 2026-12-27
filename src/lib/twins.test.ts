// T-283 — Twin-Registry + gespiegelte Goldens, PWA-Seite.
//
// tests/fixtures/parity/TWINS.json listet jeden handgepflegten Zwilling Python <-> TS samt
// Absicherung; twin_goldens.json traegt Eingaben + Erwartungswerte aus der Python-Referenz
// (Desktop: tests/parity_generate_twins.py, geprueft in tests/test_t283_twins.py). Beide
// Dateien gehoeren dem Desktop-Repo und sind per MANIFEST.json gekoppelt (parity.test.ts).
import { applyLabelToCls, mergeLabels, normalizeLabel, type RunLabel } from './strava/labels'
import { findLabelledBlocks, matchBlocksToPlan, matchWithLabel, planMatchResultText } from './strava/planMatch'
import { testVdotAnchors, vdotAt } from './vdotAt'
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { computeAtlCtl, runRtss, runHrtss, bikeTss, parseRuns, efficiencyFactorTrend, localISODate } from './strava'
import type { ActivityStreams, StravaActivity } from './strava'
import { racePredictor, formatPace } from './vdot'
import { injuryRisk } from './analytics'
import { syncedSessionForTag } from './plan'
import { testVortagHinweise } from './planAnsicht'
import type { SyncedPlanWeek, SyncedPlanSession } from './plan'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '../..')
const FIXTURE_DIR = resolve(REPO, 'tests/fixtures/parity')
const load = (f: string) => JSON.parse(readFileSync(resolve(FIXTURE_DIR, f), 'utf-8'))

interface Twin { python: string | null; ts: string; guard: 'fixture' | 'golden' | 'none'; note: string }
const twins = load('TWINS.json') as { kind: string; twins: Twin[] }

describe('T-283 Twin-Registry', () => {
  it('hat die erwartete Form', () => {
    expect(twins.kind).toBe('twin_registry')
    expect(twins.twins.length).toBeGreaterThanOrEqual(30)
    for (const t of twins.twins) expect(['fixture', 'golden', 'none']).toContain(t.guard)
  })

  for (const t of twins.twins) {
    it(`${t.ts} wird exportiert`, () => {
      const [path, sym] = t.ts.split('#')
      const file = resolve(REPO, path)
      expect(existsSync(file), `${path} fehlt`).toBe(true)
      const re = new RegExp(`^export\\s+(?:async\\s+)?(?:function|const|let|class)\\s+${sym}\\b`, 'm')
      expect(re.test(readFileSync(file, 'utf-8')), `${sym} nicht exportiert in ${path}`).toBe(true)
    })
  }
})

// ---------------------------------------------------------------------------
// Neu gefundene Wert-Divergenzen (Fall-ID -> Grund + Ticket). Eintraege laufen als
// it.fails: wird der PWA-Port korrigiert, wird der Test rot und der Eintrag MUSS raus.
// Die Liste darf nur schrumpfen (wie KNOWN_DIVERGENCES in parity.test.ts).
// ---------------------------------------------------------------------------
// T-283 fand 8 Eintraege; T-292 hat alle behoben (Hike-Filter, Rundungsreihenfolge, Python-round,
// deltaPct null). Neue Divergenz -> Eintrag + Ticket.
const GOLDEN_DIVERGENCES: Record<string, string> = {}

const gold = load('twin_goldens.json')
const TOL = 1e-9

function diff(a: unknown, e: unknown, path = ''): string[] {
  if (e !== null && typeof e === 'object' && !Array.isArray(e)) {
    if (a === null || typeof a !== 'object') return [`${path}: ${JSON.stringify(a)} != Python object`]
    const ao = a as Record<string, unknown>, eo = e as Record<string, unknown>
    const keys = [...new Set([...Object.keys(ao), ...Object.keys(eo)])].sort()
    return keys.flatMap(k => !(k in eo) ? [`${path}.${k}: nur PWA`] : !(k in ao)
      ? [`${path}.${k}: fehlt in PWA (Python ${JSON.stringify(eo[k])})`] : diff(ao[k], eo[k], `${path}.${k}`))
  }
  if (Array.isArray(e)) {
    if (!Array.isArray(a) || a.length !== e.length) return [`${path}: ${JSON.stringify(a)} != Python ${JSON.stringify(e)}`]
    return e.flatMap((x, i) => diff(a[i], x, `${path}[${i}]`))
  }
  if (typeof e === 'number' && typeof a === 'number') return Math.abs(a - e) <= TOL ? [] : [`${path}: ${a} != Python ${e}`]
  return a === e ? [] : [`${path}: ${JSON.stringify(a)} != Python ${JSON.stringify(e)}`]
}

function goldenIt(id: string, actual: () => unknown, expected: unknown) {
  const run = () => { const d = diff(actual(), expected, id); expect(d, d.join('\n  ')).toEqual([]) }
  if (id in GOLDEN_DIVERGENCES) it.fails(`${id} (bekannte Divergenz: ${GOLDEN_DIVERGENCES[id]})`, run)
  else it(id, run)
}

/** days_ago -> start_date_local (lokales Datum 12:00, Strava-Z-Suffix) — wie materialize() in Python. */
function materialize(acts: Record<string, unknown>[]): StravaActivity[] {
  return acts.map(({ days_ago, ...rest }) => {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (days_ago as number))
    const s = `${localISODate(d)}T12:00:00Z`
    return { ...rest, start_date: s, start_date_local: s } as unknown as StravaActivity
  })
}

type Acts = Record<string, unknown>[]
type Thr = { lthr: number; threshold_pace_sec: number; rest_hr: number } | null

describe('T-344 Golden-Paritaet: testVdotAnchors / vdotAt', () => {
  for (const c of gold.vdot_at) {
    it(c.name, () => {
      const anchors = testVdotAnchors(c.test_runs, c.race_date, c.race_vdot)
      expect(anchors).toEqual(c.expected.anchors)
      for (const q of c.expected.at) expect(vdotAt(q.day, anchors, 44), q.day).toBe(q.vdot)
    })
  }
})

describe('T-283 Golden-Paritaet: rTSS / hrTSS / bikeTss', () => {
  const fns: Record<string, (...a: number[]) => number | null> = {
    run_rtss: (d, p, tp) => runRtss(d, p, tp),
    run_hrtss: (d, hr, lt, rh) => runHrtss(d, hr, lt, rh),
    bike_tss: (np, d, ftp) => bikeTss(np, d, ftp),
  }
  ;(gold.tss as { fn: string; args: number[]; expected: number | null }[]).forEach((c, i) =>
    goldenIt(`tss/${i}-${c.fn}(${c.args.join(',')})`, () => fns[c.fn](...c.args), c.expected))
})

describe('T-283 Golden-Paritaet: computeAtlCtl', () => {
  for (const c of gold.atl_ctl as { name: string; ftp: number | null; threshold: Thr; activities: Acts; expected: unknown }[]) {
    const thr = c.threshold ? { ...c.threshold, is_fallback: false, source: 'golden' } : undefined
    goldenIt(`atl_ctl/${c.name}`, () => computeAtlCtl(materialize(c.activities), c.ftp ?? undefined, thr), c.expected)
  }
})

describe('T-294 Golden-Paritaet: injuryRisk', () => {
  for (const c of gold.injury_risk as { name: string; ftp: number | null; threshold: Thr; activities: Acts; expected: unknown }[]) {
    const thr = c.threshold ? { ...c.threshold, is_fallback: false, source: 'golden' } : undefined
    goldenIt(`injury_risk/${c.name}`, () => {
      const r = injuryRisk(materialize(c.activities), c.ftp ?? undefined, thr)
      return {
        acwr: r.acwr, acwr_zone: r.acwrZone, acwr_label: r.acwrLabel, acwr_color: r.acwrColor,
        ramp_per_week: r.rampPerWeek, ramp_label: r.rampLabel, ramp_color: r.rampColor,
        risk_level: r.riskLevel, risk_emoji: r.riskEmoji, enough_data: r.enoughData,
      }
    }, c.expected)
  }
})

describe('T-283 Golden-Paritaet: efficiencyFactorTrend', () => {
  for (const c of gold.ef_trend as { name: string; activities: Acts; expected: unknown }[]) {
    goldenIt(`ef_trend/${c.name}`, () => {
      const r = efficiencyFactorTrend(parseRuns(materialize(c.activities)), 190, 50, 8)
      if (r === null) return null
      return {
        early_ef: r.earlyEf, recent_ef: r.recentEf, delta_ef: r.deltaEf, delta_pct: r.deltaPct,
        direction: r.direction, label: r.label, color: r.color, no_hr_data: r.noHrData,
        weekly: r.weekly.map(w => ({ ef_median: w.efMedian, ef_smooth: w.efSmooth, run_count: w.runCount })),
      }
    }, c.expected)
  }
})

describe('T-283 Golden-Paritaet: racePredictor', () => {
  type O = { weeks_to_race?: number; tsb?: number; ctl_rising?: boolean; durability_factor?: number; pace_fade_recent?: number; low_data?: boolean }
  for (const c of gold.race_predictor as { name: string; vdot: number | null; dist: number; opts: O; expected: unknown }[]) {
    goldenIt(`race_predictor/${c.name}`, () => {
      const r = racePredictor(c.vdot, c.dist, {
        weeksToRace: c.opts.weeks_to_race, tsb: c.opts.tsb, ctlRising: c.opts.ctl_rising,
        durabilityFactor: c.opts.durability_factor, paceFadeRecent: c.opts.pace_fade_recent,
        lowData: c.opts.low_data,
      })
      return {
        predicted_sec: r.predictedSec, range_low_sec: r.rangeLowSec, range_high_sec: r.rangeHighSec,
        base_sec: r.baseSec, band_pct: r.bandPct, confidence: r.confidence, eff_vdot: r.effVdot,
        fitness_gain_vdot: r.fitnessGainVdot, durability_mult: r.durabilityMult,
        taper_mult: r.taperMult, notes: r.notes,
      }
    }, c.expected)
  }
})

describe('T-283 Golden-Paritaet: formatPace (.5 rundet half-to-even wie Python round)', () => {
  for (const c of gold.format_pace as { sec: number | null; expected: string }[]) {
    goldenIt(`format_pace/${c.sec}`, () => formatPace(c.sec ?? NaN), c.expected)
  }
})

describe('T-331 Golden-Paritaet: planned_day_type (syncedSessionForTag)', () => {
  type DayCase = { name: string; act_type: string | null; sessions: SyncedPlanSession[]; expected_index: number | null }
  const cases = gold.planned_day_type as DayCase[]
  it('liefert alle 10 Faelle', () => expect(cases).toHaveLength(10))
  for (const c of cases) {
    goldenIt(`planned_day_type/${c.name}`, () => {
      const week = { sessions: c.sessions } as unknown as SyncedPlanWeek
      const got = syncedSessionForTag(week, 'Do', c.act_type ?? undefined)
      return got === null ? null : c.sessions.indexOf(got)
    }, c.expected_index)
  }
})

describe('T-355 Golden-Paritaet: pretest_conflicts (testVortagHinweise)', () => {
  type Fall = { name: string; today: string; week: string; weeks: SyncedPlanWeek[]; expected: string[] }
  const cases = gold.pretest_conflicts as Fall[]
  it('liefert alle 7 Faelle', () => expect(cases).toHaveLength(7))
  for (const c of cases) {
    goldenIt(`pretest_conflicts/${c.name}`, () => testVortagHinweise(c.weeks, c.week, new Date(`${c.today}T10:00:00`)), c.expected)
  }
})

describe('T-348 Golden-Paritaet: Korrektur einer Einheit', () => {
  // Python-Felder (snake_case) -> TS-Felder; planned bleibt snake_case wie in sync.json.
  const camel = (x: unknown): unknown => Array.isArray(x) ? x.map(camel)
    : x !== null && typeof x === 'object'
      ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), k === 'korrektur' ? v : camel(v)]))
      : x
  const g = gold.run_labels
  it('normalizeLabel', () => {
    expect(g.normalize.length).toBeGreaterThan(10)
    for (const c of g.normalize) expect(normalizeLabel(c.input), JSON.stringify(c.input)).toEqual(c.expected)
  })
  it('mergeLabels', () => { for (const c of g.merge) expect(mergeLabels(...c.input)).toEqual(c.expected) })
  it('applyLabelToCls', () => {
    for (const c of g.cls) {
      const cls = camel(g.classifications[c.input.cls]) as Parameters<typeof applyLabelToCls>[0]
      expect(applyLabelToCls(cls, c.input.label as RunLabel, camel(c.input.found ?? null) as Parameters<typeof applyLabelToCls>[2]), JSON.stringify(c.input)).toEqual(camel(c.expected))
    }
  })
  it('matchWithLabel', () => {
    for (const c of g.match) {
      const res = matchWithLabel(camel(c.input.match) as Parameters<typeof matchWithLabel>[0], c.input.planned, c.input.label)
      expect(res, JSON.stringify(c.input.label) + c.input.planned.kind).toEqual(camel(c.expected.result))
      expect(planMatchResultText(res)).toBe(c.expected.text)
    }
  })
  it('Suche mit den Angaben des Nutzers', () => {
    expect(g.search.length).toBeGreaterThan(10)
    const leer = camel(g.classifications.leer) as Parameters<typeof findLabelledBlocks>[1]
    for (const { input: { verlauf, planned, label }, expected } of g.search) {
      const v = (verlauf as [number, number][]).flatMap(([sek, ms]) => Array<number>(sek).fill(ms))
      let m = 0
      const s = { time: v.map((_, i) => i), velocity_smooth: v, distance: v.map((_, i) => i ? (m += v[i - 1]) : 0) } as unknown as ActivityStreams
      const res = matchWithLabel(matchBlocksToPlan(leer, planned, s, 50), planned, label, s, 50)
      expect(findLabelledBlocks(s, leer, label, 50), JSON.stringify(label)).toEqual(camel(expected.blocks))
      expect(res, JSON.stringify(label)).toEqual(camel(expected.result))
      expect(planMatchResultText(res)).toBe(expected.text)
    }
  })
})
