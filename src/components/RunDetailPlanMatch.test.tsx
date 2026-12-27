// T-307: Plan-first-Anzeige im RunDetail (Desktop-Vorbild T-306/T-311) auf echten Parity-Fixtures:
// 18.10. MP-Finish found, 10.08. Strides-Tag als Dauerblock (missed), synthetisch 2/3 Tempo (partial).
import { describe, it, expect, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PlanMatchPanel, showPlanMatch, planCheck, planMatchSentence } from './RunDetail'
import { classifyWorkoutStructure, type ActivityStreams, type ActivitySummary } from '../lib/strava'
import { matchBlocksToPlan } from '../lib/strava/planMatch'
import { analyzeRun } from '../lib/vdot'
import type { WorkoutStrukturDaten, WorkoutSession } from '../lib/plan'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const FIX = resolve(dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/parity')

function load(name: string) {
  const fx = JSON.parse(readFileSync(resolve(FIX, `${name}.json`), 'utf-8'))
  const s = fx.input.streams as ActivityStreams & { heartrate: number[] }
  const planned = fx.input.planned as WorkoutStrukturDaten
  const cls = classifyWorkoutStructure(s.time, s.velocity_smooth, s.heartrate.length ? s.heartrate : undefined,
    fx.input.vdot, s.distance)
  const match = matchBlocksToPlan(cls, planned, s, fx.input.vdot)!
  return { fx, s, planned, cls, match }
}

let root: Root | null = null, host: HTMLDivElement | null = null
function render(el: React.ReactElement): HTMLDivElement {
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(el))
  return host
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null })

describe('PlanMatchPanel (T-307)', () => {
  it('18.10. MP-Finish: Header je Art, found-Status, Segment-Lage + Balken', () => {
    const { planned, match, fx } = load('real_longrun_ff_18km_mp')
    expect(showPlanMatch(match)).toBe(true)
    const el = render(<PlanMatchPanel match={match} planned={planned} totalKm={fx.input.distance_km} />)
    const text = el.textContent ?? ''
    expect(text).toContain('🏁 MP-Finish (1×~9,0 km)')
    expect(text).toContain('✅ Plan-Abgleich: 1/1 gefunden')
    expect(text).toContain('km 16,1–25,1')
    expect(text).toContain('✅ gefunden')
    expect(text).not.toContain('⚠️')
    const bar = el.querySelector('[data-testid="plan-segment-bar"]')!
    expect(bar.querySelectorAll('div[title]').length).toBe(1)
    // FL1: Begriffe per Tap (ⓘ-Toggle, 44 px) statt title-Tooltip
    expect(el.querySelector('[title^="MP-Finish"]')).toBeNull()
    const btn = el.querySelector('button.kpi-help-btn') as HTMLButtonElement
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(el.querySelectorAll('.kpi-help').length).toBe(0)
    act(() => btn.click())
    const help = [...el.querySelectorAll('.kpi-help')].map(x => x.textContent)
    expect(help).toEqual([expect.stringMatching(/^MP-Finish \(Fast-Finish-Longrun\): /),
      expect.stringMatching(/^Plan-Abgleich \(Plan-first-Erkennung\): /)])
  })

  it('Strides-Tag als Dauerblock: andere Einheit, ohne „nicht gefunden“ (T-344)', () => {
    const { planned, match } = load('real_tempo_2x10min')
    expect(match.ergebnisStatus).toBe('andere_einheit')
    const text = render(<PlanMatchPanel match={match} planned={planned} totalKm={9} />).textContent ?? ''
    expect(text).toContain('⚡ Strides (andere Einheit)')
    expect(text).toContain('Andere Einheit: Der Lauf hat eine andere Struktur als geplant.')
    expect(text).not.toMatch(/nicht gefunden|verfehlt/)
  })

  it('nicht_gelaufen: schnellstes Fenster + Ergebnis-Satz, Header „nicht gelaufen“', () => {
    const { planned, match: m } = load('real_tempo_2x10min')
    const match = { ...m, ergebnisStatus: 'nicht_gelaufen' as const }
    expect(match.status).toBe('missed')
    expect(showPlanMatch(match)).toBe(true)
    const text = render(<PlanMatchPanel match={match} planned={planned} totalKm={9} />).textContent ?? ''
    expect(text).toContain('⚡ Strides (nicht gelaufen)')
    expect(text).toContain('Nicht gelaufen: Das Zieltempo 3:49/km wurde im Lauf nicht erreicht.')
    expect(text).toContain('⚠️ Keiner der 6 geplanten 100-m-Blöcke gefunden – schnellstes 100-m-Fenster 4:07/km (Soll 3:49/km)')
    expect(text).toContain('— verfehlt')
  })

  it('partial: „2/3 gefunden“ + schnellstes verfehltes Fenster', () => {
    const { planned, match: m } = load('synthetic_tempo_stop')
    const match = { ...m, ergebnisStatus: 'teilweise' as const }
    const text = render(<PlanMatchPanel match={match} planned={planned} totalKm={10} />).textContent ?? ''
    expect(text).toContain('🔥 Tempo (2/3 gefunden)')
    expect(text).toMatch(/⚠️ Nur 2 von 3 geplanten 10-min-Blöcken gefunden – schnellstes verfehltes 10-min-Fenster \d:\d\d\/km \(Soll /)
  })

  it('generisches Ergebnis nur bei matched primaer', () => {
    const base = { matched: false, plannedReps: 4, foundReps: 0, reps: [], targetPaceSec: 241, zone: 'I' as const,
      execution: null, label: '0×~1,0 km', status: 'missed' as const, segments: [], source: 'generic' as const }
    expect(showPlanMatch(base)).toBe(false)
    expect(showPlanMatch({ ...base, matched: true })).toBe(true)
    expect(showPlanMatch(null)).toBe(false)
  })
})

describe('planCheck mit Plan-Abgleich (T-307, Desktop T-311)', () => {
  const act_ = { id: 1, distanceKm: 8.1, paceSec: 330 } as unknown as ActivitySummary
  const session = {
    session: 'Speed', typ: 'Speed', distanzKm: 8, vorgabe: 'Easy + 6×100m Strides', struktur: '',
    dauerMin: 45, hinweis: '', wochentag: 'Mo',
  } as unknown as WorkoutSession
  const analysis = analyzeRun(330, 8.1, undefined, undefined, 49.4, 190, 50, 'Basis', false, false)

  it('Strides-Zaehlung entfaellt bei plan-gefundenem Abgleich, bleibt bei missed', () => {
    const { cls, match } = load('real_strides_6x100')
    expect(match.status).toBe('found')
    const withPlan = planCheck(session, act_, cls, analysis, match).map(c => c.text).join(' | ')
    expect(withPlan).not.toMatch(/Strides:/)
    const missed = { ...match, status: 'missed' as const }
    expect(planCheck(session, act_, cls, analysis, missed).map(c => c.text).join(' | ')).toMatch(/Strides:/)
    expect(planCheck(session, act_, cls, analysis).map(c => c.text).join(' | ')).toMatch(/Strides:/)
  })
})

describe('planMatchSentence (T-307, Desktop T-311)', () => {
  it('found ersetzt den Ø-Pace-Hinweis, missed nicht', () => {
    const { planned, match } = load('real_longrun_ff_18km_mp')
    expect(planMatchSentence(match, planned, '4:51')).toBe(
      'Plan-Abgleich: 🏁 MP-Finish (1×~9,0 km) — Ø-Pace 4:51 /km mittelt Aufwärmen und Plan-Anteile; ' +
      'maßgeblich sind die Segmente der geplanten Einheit.')
    const missed = load('real_tempo_2x10min')
    expect(planMatchSentence(missed.match, missed.planned, '4:40')).toBeNull()
    expect(planMatchSentence(null, planned, '4:51')).toBeNull()
  })

  it('FL1: auch generischer Fallback mit Treffer ersetzt Ø-Pace-Hinweise (Desktop T-311 prueft nur den Status)', () => {
    const { planned, cls, match } = load('real_strides_6x100')
    const generic = { ...match, source: 'generic' as const, segments: [] }
    expect(planMatchSentence(generic, planned, '5:30')).toMatch(/^Plan-Abgleich: ⚡ Strides \(6×~0,1 km\)/)
    const session = { session: 'Speed', typ: 'Speed', distanzKm: 8, vorgabe: 'Easy + 6×100m Strides', struktur: '',
      dauerMin: 45, hinweis: '', wochentag: 'Mo' } as unknown as WorkoutSession
    const analysis = analyzeRun(330, 8.1, undefined, undefined, 49.4, 190, 50, 'Basis', false, false)
    const act_ = { id: 1, distanceKm: 8.1, paceSec: 330 } as unknown as ActivitySummary
    expect(planCheck(session, act_, cls, analysis, generic).map(c => c.text).join(' | ')).not.toMatch(/Strides:/)
    expect(planMatchSentence({ ...generic, status: 'missed' }, planned, '5:30')).toBeNull()
  })
})
