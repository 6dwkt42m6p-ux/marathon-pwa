// T-347: Anzeige-Ableitungen für Heute und Plan (künstliche Daten).
import { describe, it, expect } from 'vitest'
import { wochenListe, wochenTage, phasenGruppen, verschiebeRegel, istVergangen, darfZuruecksetzen } from './planAnsicht'
import { einheitTitel, klartext, schritte, ablaufSegmente } from './einheitText'
import type { SyncedPlan, SyncedPlanSession } from './githubSync'
import type { ActivitySummary } from './strava'

const s = (tag: string, extra: Partial<SyncedPlanSession> = {}): SyncedPlanSession => ({
  tag, original_tag: tag, typ: 'Easy', km: 10, vorgabe: '5:00 /km (Z2)', struktur: '10 km @ 5:00 /km (Z2).', dauer: '50 min', hinweis: 'x', ...extra,
})
const act = (id: number, datum: string, actType: 'run' | 'ride' | 'hike' = 'run', km = 10) =>
  ({ id, actType, distanceKm: km, date: new Date(`${datum}T08:00:00`), name: 'Test' }) as ActivitySummary
const plan = (weeks: [string, string, SyncedPlanSession[]][]) => ({
  weeks: weeks.map(([week_start, phase, sessions], i) => ({ week_nr: i + 1, week_start, phase, planned_km: 40, is_current: false, sessions })),
}) as SyncedPlan

const HEUTE = new Date('2026-12-26T10:00:00')  // Samstag

describe('wochenListe', () => {
  it('lückenlos vom ältesten Lauf bis zur letzten Planwoche, Lücken ohne Plan', () => {
    const l = wochenListe(plan([['2026-12-21', 'Aufbau', []], ['2026-12-28', 'Aufbau', []]]), [act(1, '2026-12-02', 'run', 8)], HEUTE)
    expect(l.map(w => w.montag)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'])
    expect(l.map(w => w.plan !== null)).toEqual([false, false, false, true, true])
    expect(l.map(w => w.zeit)).toEqual(['vergangen', 'vergangen', 'vergangen', 'laufend', 'kommend'])
    expect(l.map(w => w.gelaufen)).toEqual([8, 0, 0, 0, null])
    expect(l[0].geplant).toBeNull()
  })

  it('ohne Aktivitäten keine gelaufenen km', () => {
    expect(wochenListe(plan([['2026-12-14', 'Basis', []]]), [], HEUTE)[0].gelaufen).toBeNull()
  })

  it('Phasen werden zu zusammenhängenden Gruppen', () => {
    const l = wochenListe(plan([['2026-12-07', 'Basis', []], ['2026-12-14', 'Basis (Entlastung)', []], ['2026-12-21', 'Aufbau', []]]), [], HEUTE)
    expect(phasenGruppen(l).map(g => [g.name, g.wochen.length])).toEqual([['Basis', 2], ['Aufbau', 1]])
  })
})

describe('wochenTage', () => {
  const woche = (sessions: SyncedPlanSession[], acts: ActivitySummary[]) => {
    const l = wochenListe(plan([['2026-12-21', 'Aufbau', sessions]]), acts, HEUTE)
    return wochenTage(l[l.length - 1], acts, HEUTE)
  }
  const status = (t: ReturnType<typeof woche>) => t.map(d => d.eintraege.map(e => e.status).join('+'))

  it('erledigt, ausgefallen, zusätzlich, heute, geplant', () => {
    const t = woche(
      [s('Di'), s('Mi'), s('Sa'), s('So')],
      [act(1, '2026-12-14'), act(2, '2026-12-23'), act(3, '2026-12-24')],
    )
    expect(status(t)).toEqual(['', 'ausgefallen', 'erledigt', 'zusaetzlich', '', 'heute', 'geplant'])
  })

  it('Doppeltag: Lauf zur Laufeinheit, Rad zur Rolle; Wanderung ist zusätzlich', () => {
    const rolle = s('Mo', { typ: 'Aerob', km: null, rolle: { art: 'kurz', dauer_min: [40, 50], hf: null, watt: null, ftp_test: false } })
    const t = woche([s('Mo'), rolle], [act(1, '2026-12-21', 'ride'), act(2, '2026-12-21', 'hike'), act(3, '2026-12-21')])
    expect(t[0].eintraege.map(e => [e.session?.typ ?? null, e.akt?.id ?? null])).toEqual([['Easy', 3], ['Aerob', 1], [null, 2]])
  })

  it('ohne Aktivitätsdaten wird nichts als ausgefallen behauptet', () => {
    expect(status(woche([s('Di')], []))[1]).toBe('offen')
  })
})

describe('optionale Einheiten (T-354)', () => {
  const opt = (tag: string, km: number | null = 5) => s(tag, { km, optional: true } as Partial<SyncedPlanSession>)
  const reise = (sessions: SyncedPlanSession[], acts: ActivitySummary[]) => {
    const w = wochenListe(plan([['2026-12-21', 'Urlaub 🏝️', sessions]]), acts, HEUTE).at(-1)!
    return { w, tage: wochenTage(w, acts, HEUTE) }
  }

  it('nicht gelaufen: optional statt ausgefallen; gelaufen: erledigt', () => {
    const { tage } = reise([s('Mo'), opt('Di'), opt('Mi'), opt('Sa'), opt('So')], [act(1, '2026-12-14'), act(2, '2026-12-23', 'run', 5)])
    expect(tage.flatMap(t => t.eintraege.map(e => e.status))).toEqual(['ausgefallen', 'optional', 'erledigt', 'heute', 'geplant'])
  })

  it('zählen nicht zum Wochen-Soll, gelaufene km zählen', () => {
    const { w } = reise([s('Mo', { km: 30 }), opt('Di'), opt('Mi')], [act(1, '2026-12-21', 'run', 30), act(2, '2026-12-22', 'run', 5)])
    expect([w.geplant, w.optional, w.gelaufen]).toEqual([30, 10, 35])
    expect(reise([opt('Di'), opt('Mi', null)], []).w).toMatchObject({ geplant: 0, optional: 40 })
    expect(reise([s('Mo')], []).w).toMatchObject({ geplant: 40, optional: 0 })
  })

  it('Reisewoche heißt nicht Urlaub, andere Urlaubswochen schon', () => {
    const name = (x: SyncedPlanSession[]) => phasenGruppen([reise(x, []).w])[0].name
    expect(name([s('Mo'), opt('Di')])).toBe('Reise, Laufen optional')
    expect(name([s('Mo')])).toBe('Urlaub 🏝️')
  })

  it('Verschieben kündigt für eine optionale Einheit kein „ausgefallen“ an', () => {
    const hinweis = (x: SyncedPlanSession) => {
      const { w, tage } = reise([s('Di'), x], [act(1, '2026-12-14')])
      const r = verschiebeRegel(w, tage, tage[1].eintraege[0], HEUTE)
      return r && r.sperre === null ? r.hinweis : 'gesperrt'
    }
    expect(hinweis(s('So'))).toContain('ausgefallen')
    expect(hinweis(opt('So'))).toBeNull()
  })
})

describe('wochenTage am Renntag', () => {
  const einlaufen = s('So', { typ: 'Pre-Race', km: 2 })
  const rennen = s('So', { typ: 'Wettkampf', km: null, dauer: 'Zielzeit' })
  const ids = (acts: ActivitySummary[], renn: { datum: string; typ: 'hm' | 'marathon' }[] = [], sessions = [einlaufen, rennen]) => {
    const jetzt = new Date('2026-12-27T20:00:00')
    const l = wochenListe(plan([['2026-12-21', 'Renntag', sessions]]), acts, jetzt)
    return wochenTage(l[l.length - 1], acts, jetzt, renn)[6].eintraege.map(e => [e.session?.typ ?? null, e.akt?.id ?? null])
  }
  const lauf = (id: number, km: number) => act(id, '2026-12-27', 'run', km)
  const M = [{ datum: '2026-12-27', typ: 'marathon' as const }]

  it('Rennen bekommt den langen Lauf, Einlaufen den kurzen', () => {
    expect(ids([lauf(1, 2), lauf(2, 42.3)], M)).toEqual([['Pre-Race', 1], ['Wettkampf', 2]])
    expect(ids([lauf(1, 2), lauf(2, 42.3)], M, [rennen])).toEqual([['Wettkampf', 2], [null, 1]])
  })

  it('Renndistanz aus dem Renntyp; ohne Renntermin der längste Lauf', () => {
    expect(ids([lauf(1, 21.2), lauf(2, 25)], [{ datum: '2026-12-27', typ: 'hm' }], [rennen])).toEqual([['Wettkampf', 1], [null, 2]])
    expect(ids([lauf(1, 3), lauf(2, 42.3)], [], [rennen])).toEqual([['Wettkampf', 2], [null, 1]])
  })

  it('nur das Rennen erfasst: es geht nicht ans Einlaufen; nur Einlaufen erfasst: nicht ans Rennen', () => {
    expect(ids([lauf(2, 42.3)], M)).toEqual([['Pre-Race', null], ['Wettkampf', 2]])
    expect(ids([lauf(1, 2)], M)).toEqual([['Pre-Race', 1], ['Wettkampf', null]])
  })
})

describe('verschiebeRegel', () => {
  const regel = (sessions: SyncedPlanSession[], tag: string, acts = [act(9, '2026-12-14')], montag = '2026-12-21') => {
    const l = wochenListe(plan([[montag, 'Aufbau', sessions]]), acts, HEUTE)
    const w = l.find(x => x.montag === montag)!
    const tage = wochenTage(w, acts, HEUTE)
    return verschiebeRegel(w, tage, tage.flatMap(t => t.eintraege).find(e => e.tag === tag && e.session)!, HEUTE)
  }
  const gesperrt = (r: ReturnType<typeof regel>) => r && r.sperre === null ? Object.keys(r.ziele) : null

  it('vergangene Woche: nichts zu verschieben', () => {
    expect(regel([s('Di')], 'Di', [], '2026-12-14')).toBeNull()
    expect(istVergangen('2026-12-14', HEUTE)).toBe(true)
    expect(istVergangen('2026-12-21', HEUTE)).toBe(false)
  })

  it('erledigte Einheit, Rennen, Einlaufen und Kollision (verschiedene Ursprungstage) sind gesperrt', () => {
    expect(regel([s('Di')], 'Di', [act(1, '2026-12-22')])?.sperre).toMatch(/Erledigt/)
    expect(regel([s('Sa', { typ: 'Wettkampf', km: null })], 'Sa')?.sperre).toMatch(/Renn/)
    expect(regel([s('So', { typ: 'Pre-Race' })], 'So')?.sperre).toMatch(/Renn/)
    expect(regel([s('So'), s('So', { original_tag: 'Do' })], 'So')?.sperre).toMatch(/Zwei Einheiten/)
  })

  it('echter Doppeltag (Lauf + Rolle) wandert gemeinsam, außer ein Teil ist erledigt', () => {
    const tag = [s('Sa'), s('Sa', { typ: 'Aerob', km: null })]
    expect(gesperrt(regel(tag, 'Sa'))).toEqual(['Mo', 'Di', 'Mi', 'Do', 'Fr'])
    expect(regel(tag, 'Sa', [act(1, '2026-12-26', 'ride')])?.sperre).toMatch(/Erledigt/)
  })

  it('Zurücksetzen nur ohne erledigte verschobene Einheit', () => {
    const tage = (acts: ActivitySummary[]) => {
      const l = wochenListe(plan([['2026-12-21', 'Aufbau', [s('Mi', { original_tag: 'Di' }), s('So', { original_tag: 'Sa' })]]]), acts, HEUTE)
      return wochenTage(l[l.length - 1], acts, HEUTE)
    }
    expect(darfZuruecksetzen(tage([]))).toBe(true)
    expect(darfZuruecksetzen(tage([act(1, '2026-12-23')]))).toBe(false)
  })

  it('Ziele: vergangen, erledigt, Rennen, Doppeltag; ausgefallene Einheit darf ab heute', () => {
    const r = regel([s('Mi'), s('Do'), s('Sa', { typ: 'Wettkampf', km: null }), s('So'), s('So', { original_tag: 'Fr' })], 'Mi', [act(1, '2026-12-24')])
    expect(gesperrt(r)).toEqual(['Mo', 'Di', 'Do', 'Fr', 'Sa', 'So'])
    const r2 = regel([s('Mi'), s('So')], 'Mi', [act(1, '2026-12-14')])
    expect(gesperrt(r2)).toEqual(['Mo', 'Di', 'Do', 'Fr'])
    expect(r2 && r2.sperre === null && r2.hinweis).toMatch(/Mittwoch/)
  })

  it('kommende Woche: kein Tag vergangen, Testlauf verschiebbar', () => {
    expect(gesperrt(regel([s('Fr', { typ: 'Test 🎯' })], 'Fr', [], '2026-12-28'))).toEqual([])
  })
})

describe('einheitText', () => {
  it('Titel aus der Struktur, sonst aus dem Typ', () => {
    const sd = (kind: 'intervals' | 'tempo' | 'strides' | 'test', reps: number, rep_m: number | null, rep_sec: number | null = null) =>
      ({ kind, reps, rep_m, rep_sec, target_pace_sec: 240, zone: 'I' as const, rest_sec: 90, wu_km: 2, cd_km: 1 })
    expect(einheitTitel(s('Di', { typ: 'Qualität ⭐', struktur_daten: sd('intervals', 5, 1000) }))).toBe('5 × 1000 m')
    expect(einheitTitel(s('Di', { typ: 'Qualität ⭐', struktur_daten: sd('tempo', 2, null, 600) }))).toBe('2 × 10 min Schwelle')
    expect(einheitTitel(s('Di', { struktur_daten: sd('strides', 6, 100) }))).toBe('Locker mit Strides')
    expect(einheitTitel(s('Di', { typ: 'Test 🎯', struktur_daten: sd('test', 1, 5000) }))).toBe('Testlauf 5 km')
    expect(einheitTitel(s('Di'))).toBe('Locker')
    expect(einheitTitel(s('So', { typ: 'Ausdauer', dauer: '104–124 min' }))).toBe('Langer Lauf')
    expect(einheitTitel(s('Mi', { typ: 'Ausdauer', dauer: '57–64 min' }))).toBe('Ausdauerlauf')
    expect(einheitTitel(s('Di', { typ: 'Aerob', km: null }))).toBe('Rad locker')
  })

  it('Klartext ohne Zeichen und Kürzel', () => {
    expect(klartext('4:54+ /km (Z1–Z2) 🏁')).toBe('4:54 /km oder langsamer (Pulszone 1–2)')
    expect(klartext('5×1000m @ 4:00 /km (I-Pace, Z5)')).toBe('5 × 1000 m in 4:00 /km (Intervalltempo, Pulszone 5)')
    expect(klartext('0.5 km Easy auslaufen')).toBe('0,5 km locker auslaufen')
  })

  it('Schritte aus den Pfeilen', () => {
    expect(schritte(s('Di', { struktur: '2 km @ 4:54 /km einlaufen → 5 km maximal → auslaufen' })))
      .toEqual(['2 km in 4:54 /km einlaufen', '5 km maximal', 'Auslaufen'])
  })

  it('Ablaufgrafik: je Wiederholung Arbeit und Pause', () => {
    const seg = ablaufSegmente(s('Di', { km: 10, struktur_daten: { kind: 'intervals', reps: 5, rep_m: 1000, rep_sec: null, target_pace_sec: 240, zone: 'I', rest_sec: 90, wu_km: 3, cd_km: 2 } }))
    expect(seg.filter(x => x.zone === 5)).toHaveLength(5)
    expect(seg).toHaveLength(2 + 5 + 4)
    expect(ablaufSegmente(s('Di'))).toEqual([{ g: 10, zone: 2 }])
  })
})
