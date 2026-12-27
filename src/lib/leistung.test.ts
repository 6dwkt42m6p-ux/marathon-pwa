// T-349: Datenvertrag plan.performance / plan.load, Belastungsverlauf, Wochenreihen, Tempi und Rennlage.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { parsePerformance, parseLoad, tempoZeilen, pulsZeilen, rennLage, marathonHeute, rennenVorbei, renntagsPrognose } from './leistung'
import { ctlVerlauf, wochenReihe, verlaufAbgleich, VERLAUF_ABWEICHUNG } from './verlauf'
import { computeAtlCtl, type StravaActivity } from './strava'
import { buildPaceTable, racePredictor, timeForVdot, lthrZones } from './vdot'

const voll = {
  anchor: { date: '2030-05-05', source: 'test', vdot: 45, reliable: true }, threshold_sec: 270, threshold_range_sec: [264, 276],
  marathon_sec: 12600, marathon_range_sec: [12000, 13200], marathon_date: '2030-10-13', marathon_name: 'Musterlauf', trend: 'gehalten', test_recommended: false,
  next_test: '2030-08-01', evidence: [{ date: '2030-06-10', kind: 'threshold', pace_sec: 275, hr: 150 }],
}

describe('parsePerformance', () => {
  it('übernimmt gültige Daten unverändert', () => expect(parsePerformance(voll)).toEqual(voll))
  it('fehlend oder ohne Schwelle: null', () => {
    for (const x of [undefined, null, 'x', [], {}, { ...voll, threshold_sec: 0 }, { ...voll, threshold_sec: '270' }]) {
      expect(parsePerformance(x)).toBeNull()
    }
  })
  it('erfindet weder Richtung noch Spanne', () => {
    const p = parsePerformance({ threshold_sec: 270, trend: 'super', threshold_range_sec: [1], marathon_range_sec: [1, 2] })!
    expect(p.trend).toBeNull()
    expect(p.threshold_range_sec).toBeNull()
    expect(p.marathon_sec).toBeNull()
    expect(p.marathon_range_sec).toBeNull()   // Spanne nie ohne zugehörige Zeit
    expect(p.anchor).toBeNull()
    expect(p.evidence).toEqual([])
  })
  it('kaputte Belege fallen einzeln weg', () => {
    const p = parsePerformance({ ...voll, evidence: [null, { date: 'gestern' }, voll.evidence[0], { date: '2030-06-01', kind: 'easy', pace_sec: 300, hr: null }] })!
    expect(p.evidence.map(e => e.date)).toEqual(['2030-06-10', '2030-06-01'])
    expect(p.evidence[1].hr).toBeNull()
  })
  it('Renntag und Sicherheit defensiv: fehlend, kaputt oder ohne Zeit wird null', () => {
    const alt = parsePerformance({ ...voll, marathon_date: undefined, marathon_name: undefined, anchor: { date: '2030-05-05', source: 'test', vdot: 45 } })!
    expect([alt.marathon_date, alt.marathon_name, alt.anchor!.reliable]).toEqual([null, null, null])
    for (const x of ['13.10.2030', 5, null, {}]) expect(parsePerformance({ ...voll, marathon_date: x })!.marathon_date).toBeNull()
    expect(parsePerformance({ ...voll, marathon_date: 'x' })!.marathon_name).toBeNull()
    expect(parsePerformance({ ...voll, marathon_sec: null })!.marathon_date).toBeNull()
    expect(parsePerformance({ ...voll, anchor: { ...voll.anchor, reliable: 'nein' } })!.anchor!.reliable).toBeNull()
    expect(parsePerformance({ ...voll, anchor: { ...voll.anchor, reliable: false } })!.anchor!.reliable).toBe(false)
  })
})

describe('renntagsPrognose', () => {
  const p = parsePerformance(voll)
  it('gilt bis einschließlich Renntag', () => {
    const soll = { datum: '2030-10-13', name: 'Musterlauf', sec: 12600, spanne: [12000, 13200] }
    expect(renntagsPrognose(p, new Date(2030, 5, 15))).toEqual(soll)
    expect(renntagsPrognose(p, new Date(2030, 9, 13, 20))).toEqual(soll)
    expect(renntagsPrognose(p, new Date(2030, 9, 14, 0, 5))).toBeNull()
  })
  it('ohne Plan oder ohne Renntag: null', () => {
    expect(renntagsPrognose(null)).toBeNull()
    expect(renntagsPrognose(parsePerformance({ ...voll, marathon_date: null }), new Date(2030, 5, 15))).toBeNull()
  })
})

describe('parseLoad', () => {
  const l = { ctl: 50, atl: 40, tsb: 10, ctl_run: 30, ctl_other: 20 }
  it('gültig', () => expect(parseLoad(l)).toEqual(l))
  it('ohne Aufteilung bleibt der Rest', () => expect(parseLoad({ ctl: 1, atl: 2, tsb: -1 })).toEqual({ ctl: 1, atl: 2, tsb: -1, ctl_run: null, ctl_other: null }))
  it('unvollständig oder NaN: null', () => {
    for (const x of [undefined, {}, { ...l, ctl: NaN }, { ...l, tsb: null }]) expect(parseLoad(x)).toBeNull()
  })
})

const lauf = (id: number, tag: string, km = 10): StravaActivity => ({
  id, name: 'Lauf', type: 'Run', sport_type: 'Run', start_date: `${tag}T08:00:00Z`, start_date_local: `${tag}T08:00:00Z`,
  distance: km * 1000, moving_time: km * 300, total_elevation_gain: 0,
} as StravaActivity)

describe('Verläufe', () => {
  afterEach(() => vi.useRealTimers())
  const heute = () => vi.useFakeTimers({ now: new Date(2030, 11, 26, 12) })

  it('ctlVerlauf endet heute auf demselben Wert wie computeAtlCtl, in Wochenschritten', () => {
    heute()
    const acts = [lauf(1, '2030-09-01'), lauf(2, '2030-11-10', 20), lauf(3, '2030-12-20', 8)]
    const v = ctlVerlauf(acts)
    expect(v.at(-1)!.ctl).toBe(computeAtlCtl(acts).ctl)
    expect(v.at(-1)!.datum.getDate()).toBe(26)
    expect(v.at(-2)!.datum.getDate()).toBe(19)
    expect(v[0].datum >= new Date(2030, 8, 1)).toBe(true)
  })
  it('ctlVerlauf begrenzt auf 26 Wochen und ist ohne Daten leer', () => {
    heute()
    expect(ctlVerlauf([lauf(1, '2029-12-01')])).toHaveLength(26)
    expect(ctlVerlauf([])).toEqual([])
  })
  it('wochenReihe füllt Lücken mit null Werten bis zur laufenden Woche', () => {
    heute()
    const r = wochenReihe([{ weekStart: new Date(2030, 11, 9), km: 20 }], 4, ws => ({ weekStart: ws, km: 0 }))
    expect(r.map(w => [w.weekStart.getDate(), w.km])).toEqual([[2, 0], [9, 20], [16, 0], [23, 0]])
  })
})

describe('Tempi, Zonen, Rennen', () => {
  it('Tempi aus der VDOT-Tabelle, Locker schnell vor langsam', () => {
    const p = buildPaceTable(45)
    expect(tempoZeilen(45).map(z => z.wert)).toEqual([`${p.E_high} – ${p.E_low}`, p.M, p.T, p.I, p.R])
  })
  it('Pulszonen nach Friel, offene Ränder ausgeschrieben', () => {
    const z = pulsZeilen(160, 190, 60)
    const l = lthrZones(160)
    expect(z[0].bereich).toBe(`bis ${l[0].bpmHi}`)
    expect(z[1].bereich).toBe(`${l[1].bpmLo} – ${l[1].bpmHi}`)
    expect(z[4].bereich).toBe(`ab ${l[4].bpmLo}`)
    expect(z[0].name).not.toContain('Z1')
  })
  it('Pulszonen ohne Schwelle nach Karvonen', () => {
    expect(pulsZeilen(null, 190, 60)[0].bereich).toBe('125 – 138')
  })
  it('Rennlage rechnet wie die alte Ansicht', () => {
    const jetzt = new Date('2030-12-26T12:00:00Z')
    const r = rennLage({ vdot: 45, datum: '2031-04-20', distM: 42195, zielSec: 12000, tsb: 5, ctlRising: true, paceFade: null, lowData: false }, jetzt)
    const wochen = Math.floor((new Date('2031-04-20').getTime() - jetzt.getTime()) / (7 * 86_400_000))
    expect(r.wochen).toBe(wochen)
    expect(r.pred).toEqual(racePredictor(45, 42195, { weeksToRace: wochen, tsb: 5, ctlRising: true, paceFadeRecent: null, lowData: false }))
    expect(r.heuteSec).toBeCloseTo(timeForVdot(42195, 45), 0)
    expect(marathonHeute(45)).toBe(r.heuteSec)
    expect(r.zielVdot).toBeGreaterThan(45)
  })
})

describe('rennenVorbei', () => {
  const jetzt = new Date(2030, 5, 15, 18)
  it('Renntag selbst zählt noch nicht', () => expect(rennenVorbei('2030-06-15', jetzt)).toBe(false))
  it('ab dem Folgetag vorbei', () => {
    expect(rennenVorbei('2030-06-14', jetzt)).toBe(true)
    expect(rennenVorbei('2030-06-16', jetzt)).toBe(false)
  })
})

describe('verlaufAbgleich', () => {
  const jetzt = new Date(2030, 5, 15, 18)
  const reihe = [{ datum: new Date(2030, 5, 8), ctl: 44 }, { datum: new Date(2030, 5, 15), ctl: 46 }]
  const heute = new Date(2030, 5, 15, 7).toISOString()
  it('Plan von heute: letzter Punkt nimmt den Wert aus dem Plan', () => {
    const v = verlaufAbgleich(reihe, 50, heute, jetzt)
    expect(v.abweichend).toBe(false)
    expect(v.punkte.map(p => p.ctl)).toEqual([44, 50])
    expect(v.geraet).toBe(false)
  })
  it('älterer oder undatierter Plan: Gerätewert bleibt und wird als solcher gekennzeichnet', () => {
    for (const stand of [new Date(2030, 5, 14, 7).toISOString(), undefined, 'kaputt']) {
      const v = verlaufAbgleich(reihe, 50, stand, jetzt)
      expect(v.punkte.map(p => p.ctl)).toEqual([44, 46])
      expect(v.geraet).toBe(true)
    }
  })
  it('mehr als die Schwelle daneben: keine Kurve', () => {
    expect(VERLAUF_ABWEICHUNG).toBe(0.15)
    expect(verlaufAbgleich(reihe, 46 / 1.16, heute, jetzt)).toMatchObject({ abweichend: true, punkte: [] })
    expect(verlaufAbgleich(reihe, 46 / 1.14, heute, jetzt).abweichend).toBe(false)
    expect(verlaufAbgleich([], 50, heute, jetzt)).toMatchObject({ abweichend: false, punkte: [] })
  })
})

describe('pulsZeilen ohne Schwellenpuls', () => {
  it('gibt den Anteil am Maximalpuls in Prozent an', () => {
    const zeilen = pulsZeilen(null, 200, 50)
    const [von, bis] = zeilen[4].bereich.split(' – ').map(Number)
    expect(bis).toBe(200)
    expect(zeilen[4].zusatz).toBe(`${Math.round(von / 2)}–100 % vom Maximalpuls`)
  })
})
