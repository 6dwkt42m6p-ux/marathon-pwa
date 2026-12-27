// T-348: Verlauf, Hälften, Pulszonen und Ergebnis-Texte der neuen Einheiten-Ansicht (erfundene Werte).
import { describe, it, expect } from 'vitest'
import { abschnitte, bloecke, einfach, runden, ergebnis, zonenZeit, belege } from './einheitAuswertung'
import type { ActivityStreams } from './strava'
import type { PlanMatchResult } from './strava/planMatch'

const lauf = (teile: { sek: number; ms: number; hr?: number }[]): ActivityStreams => {
  const s = { time: [0], velocity_smooth: [teile[0].ms], heartrate: [teile[0].hr ?? 0], distance: [0] }
  for (const t of teile) for (let i = 0; i < t.sek; i++) {
    s.time.push(s.time.at(-1)! + 1); s.distance.push(s.distance.at(-1)! + t.ms)
    s.velocity_smooth.push(t.ms); s.heartrate.push(t.hr ?? 0)
  }
  return s
}

describe('abschnitte', () => {
  it('zwei Hälften der Strecke mit eigenem Tempo und Puls', () => {
    const [a, b] = abschnitte(lauf([{ sek: 500, ms: 4, hr: 140 }, { sek: 400, ms: 5, hr: 160 }]), 2)
    expect(a.paceSec).toBeCloseTo(250, 0)
    expect(b.paceSec).toBeCloseTo(200, 0)
    expect([Math.round(a.hr!), Math.round(b.hr!), Math.round(b.km)]).toEqual([140, 160, 4])
  })
  it('Stehpausen und Aufzeichnungslücken zählen nicht als langsames Laufen', () => {
    const s = lauf([{ sek: 500, ms: 4 }, { sek: 300, ms: 0 }, { sek: 500, ms: 4 }])
    expect(abschnitte(s, 2).map(x => Math.round(x.paceSec!))).toEqual([250, 250])
    expect(abschnitte(s, 2)[0].hr).toBeNull()
  })
  it('ohne Streckenwerte aus dem Tempo, ohne Daten leer', () => {
    expect(abschnitte({ ...lauf([{ sek: 100, ms: 4 }]), distance: undefined }, 1)[0].paceSec).toBeCloseTo(250, 0)
    expect(abschnitte({ time: [], velocity_smooth: [] }, 2)).toEqual([])
  })
})

describe('zonenZeit', () => {
  it('Sekunden je Pulszone nach Schwellenpuls, sonst Pulsreserve; ohne Puls null', () => {
    const s = lauf([{ sek: 100, ms: 3, hr: 120 }, { sek: 50, ms: 3, hr: 170 }])
    expect(zonenZeit(s, { lthr: 160, maxHr: 190, restHr: 60 })).toEqual([100, 0, 0, 0, 50])
    expect(zonenZeit(s, { lthr: null, maxHr: 180, restHr: 60 })).toEqual([100, 0, 0, 0, 50])
    expect(zonenZeit(lauf([{ sek: 10, ms: 3 }]), { lthr: 160, maxHr: 190, restHr: 60 })).toBeNull()
  })
})

describe('einfach', () => {
  it.each([
    ['✅ Zone korrekt', 'Zone korrekt'],
    ['Easy-Pace korrekt. Aerobe Basis wird gestärkt.', 'Lockeres Tempo korrekt. Aerobe Basis wird gestärkt.'],
    ['Easy (E)', 'Locker'],
    ['Marathon-Pace (M)', 'Marathontempo'],
    ['HF 78% HFR — niedriger als Pace andeutet. Kurze Einheit?', 'Puls 78 % der Pulsreserve, niedriger als das Tempo andeutet. Kurze Einheit?'],
    ['Training statt Ruhetag — TSB aktuell im grünen Bereich, beobachte die Erholung.', 'Training statt Ruhetag, Frische aktuell im grünen Bereich, beobachte die Erholung.'],
    ['✅ Einlaufen: 2.0 km', 'Einlaufen: 2,0 km'],
    ['HF-Sensor eingefroren (45 s)', 'Pulssensor eingefroren (45 s)'],
    ['TSB aktuell bereits im Minus.', 'Frische aktuell bereits im Minus.'],
  ])('%s', (alt, neu) => expect(einfach(alt)).toBe(neu))
})

const rep = (paceSec: number, deltaSec: number) => ({ distanceM: 1000, durationSec: paceSec, paceSec, deltaSec, avgHr: 165 })
const match = (x: Partial<PlanMatchResult>) => ({
  matched: true, foundReps: 2, plannedReps: 2, reps: [rep(240, 0), rep(248, 8)], targetPaceSec: 240, execution: null, label: '',
  status: 'found', segments: [], source: 'plan', ergebnisStatus: 'gefunden', ...x,
}) as unknown as PlanMatchResult

describe('ergebnis', () => {
  const e = (x: Partial<Parameters<typeof ergebnis>[0]>) => ergebnis({
    match: null, korrektur: null, classification: null, testText: null, geladen: true, mitVorgabe: true, verdict: '✅ Zone korrekt', note: 'Easy-Pace korrekt.', ...x,
  })
  it.each([
    ['gefunden', 'Gefunden', '2 von 2 geplanten Belastungen.'],
    ['andere_einheit', 'Andere Einheit', 'Der Lauf hat eine andere Struktur als geplant.'],
    ['nicht_gelaufen', 'Nicht gelaufen', 'Das Zieltempo 4:00/km wurde im Lauf nicht erreicht.'],
    ['unsicher', 'Unsicher', 'Die geplante Einheit lässt sich nicht eindeutig erkennen.'],
  ] as const)('%s', (ergebnisStatus, titel, satz) =>
    expect(e({ match: match({ ergebnisStatus }) })).toEqual({ art: ergebnisStatus, titel, satz }))
  it('Korrektur, Testlauf, ohne Verlauf, ohne Vorgabe', () => {
    expect(e({ korrektur: { art: 'intervalle', anzahl: 5 } })).toMatchObject({ art: 'korrigiert', titel: 'Von dir korrigiert', satz: 'Intervalle, 5 Belastungen.' })
    expect(e({ testText: 'VDOT 45' })).toMatchObject({ art: 'test', titel: 'Testlauf', satz: 'VDOT 45' })
    expect(e({ geladen: false }).art).toBe('offen')
    expect(e({ mitVorgabe: false, geladen: false })).toMatchObject({ art: 'frei', titel: 'Zone korrekt', satz: 'Lockeres Tempo korrekt.' })
  })
  it('passende Korrektur nennt die Belastungen', () => {
    const k = { art: 'intervalle' as const, anzahl: 2 }
    expect(e({ match: match({ korrektur: k }), korrektur: k })).toMatchObject({ art: 'korrigiert', satz: '2 von 2 geplanten Belastungen.' })
  })
})

describe('belege', () => {
  it('Schnitt gegen Vorgabe und Spanne', () => {
    expect(belege(match({}))).toEqual([
      'Im Schnitt 4:04 /km, 4 s langsamer als die Vorgabe von 4:00 /km.',
      'Zwischen der schnellsten und der langsamsten Belastung liegen 8 s.',
    ])
  })
  it('ohne Belastungen das schnellste Stück', () => {
    expect(belege(match({ reps: [], foundReps: 0, fastestPaceSec: 270 }))).toEqual(['Schnellstes passendes Stück: 4:30 /km, Vorgabe 4:00 /km.'])
    expect(belege(null)).toEqual([])
  })
})

describe('runden', () => {
  const l = (distKm: number, paceSec: number) => ({ idx: 1, paceSec, paceFmt: '', distKm, durationSec: distKm * paceSec, role: 'easy' as const })
  const seg = (startKm: number, endKm: number, found = true) => ({ startKm, endKm, found, startSec: 0, endSec: 0, distanceM: 1000, durationSec: 240, elapsedSec: 240, paceSec: 240, deltaSec: 0, avgHr: null })
  const LAPS = [l(2, 340), l(1, 242), l(0.3, 450), l(1, 238), l(0.3, 450), l(1, 340)]
  it('Rolle aus den gefundenen Belastungen, Abstand zur Vorgabe des Plans', () => {
    const r = runden(LAPS, match({ segments: [seg(2, 3), seg(3.3, 4.3)] }))
    expect(r.map(x => x.rolle)).toEqual(['Einlaufen', 'Belastung', 'Pause', 'Belastung', 'Pause', 'Auslaufen'])
    expect(r.map(x => x.abstand)).toEqual([null, 2, null, -2, null, null])
  })
  it('ohne gefundene Belastung neutral', () => {
    for (const m of [null, match({ segments: [seg(2, 3, false)] })]) expect(new Set(runden(LAPS, m).map(x => x.rolle))).toEqual(new Set(['Runde']))
  })
  it('bloecke: zählende und entfernte Blöcke, zeitlich sortiert', () => {
    const m = match({ segments: [{ ...seg(2, 3), startSec: 700.4, endSec: 941 }, { ...seg(3, 4, false), startSec: 1100, endSec: 1300 }] })
    expect(bloecke(m, null, [{ start: 90, dauer: 60 }])).toEqual([{ start: 90, dauer: 60 }, { start: 700, dauer: 241 }])
    expect(bloecke(null, null, undefined)).toEqual([])
  })
})
