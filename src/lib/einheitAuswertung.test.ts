// T-348: Verlauf, Hälften, Pulszonen und Ergebnis-Texte der neuen Einheiten-Ansicht (erfundene Werte).
import { describe, it, expect } from 'vitest'
import { abschnitte, bloecke, einfach, runden, ergebnis, zonenZeit, belege } from './einheitAuswertung'
import type { ActivityStreams, WorkoutClassification } from './strava'
import { analyzeWorkoutLaps, formatPace, trainingPaces } from './vdot'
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
    expect(belege(match({ reps: [], foundReps: 0, fastestPaceSec: 270, korrektur: { art: 'intervalle' } }))).toEqual([])
  })
})

describe('runden', () => {
  const lap = (km: number, pace: number, i = 0) => ({ lap_index: i + 1, average_speed: 1000 / pace, distance: km * 1000, moving_time: km * pace, average_heartrate: 150 })
  const seg = (startKm: number, endKm: number, found = true) => ({ startKm, endKm, found, startSec: 0, endSec: 0, distanceM: 1000, durationSec: 240, elapsedSec: 240, paceSec: 240, deltaSec: 0, avgHr: null })
  const I = trainingPaces(45).I
  const analyse = (laps: [number, number][]) => analyzeWorkoutLaps(laps.map(([km, p], i) => lap(km, p, i)), 45)!
  const R = analyse([[2, 340], [1, I + 2], [0.3, 450], [1, I + 10], [0.3, 450], [1, I + 20], [0.3, 450], [1, I - 12], [0.3, 450], [1.5, 340]])
  const bild = (x: Partial<Parameters<typeof runden>[0]> = {}) => runden({ r: R, match: null, korrektur: null, classification: null, test: false, ...x })
  const rollen = (x?: Partial<Parameters<typeof runden>[0]>) => bild(x).zeilen.map(z => z.rolle)
  const ALLE = ['Einlaufen', 'Belastung', 'Pause', 'Belastung', 'Pause', 'Belastung', 'Pause', 'Belastung', 'Pause', 'Auslaufen']
  const NEUTRAL = Array(10).fill('Runde')
  const block = { workoutType: 'intervals', strides: [], tempoBlocks: [], intervalBlocks: [{ startSec: 0, durationSec: 240 }] } as unknown as WorkoutClassification

  it('Rolle aus den gefundenen Belastungen, Abstand zur Vorgabe des Plans', () => {
    const b = bild({ match: match({ segments: [seg(2, 3), seg(3.3, 4.3)] }) })
    expect(b.zeilen.slice(0, 6).map(x => x.rolle)).toEqual(['Einlaufen', 'Belastung', 'Pause', 'Belastung', 'Pause', 'Auslaufen'])
    expect(b.zeilen[1].abstand).toBe(Math.round(I + 2 - 240))
    expect(b.notizen).toContain('Einlaufen: 2 km')
  })
  it('ohne Plan-Abgleich die bisherige Analyse: Rollen, Ziel, Bewertung, Einlaufen, Auslaufen, Pausen', () => {
    const b = bild()
    expect(b.zeilen.map(z => z.rolle)).toEqual(ALLE)
    expect(b.zeilen.filter(z => z.rolle === 'Belastung').map(z => [z.abstand, z.wertung])).toEqual(
      [[2, 'Zieltempo erreicht'], [10, 'knapp zu langsam'], [20, 'zu langsam'], [-12, 'zu schnell']])
    expect(b.ziel).toBe(`4 Belastungen, Ziel ${R.iPaceTarget} /km (Intervalltempo).`)
    expect(b.notizen).toEqual(['Einlaufen: 2 km', 'Auslaufen: 1,5 km', 'Pausen locker genug'])
  })
  it('kurzes Einlaufen und zu schnelle Pausen wie bisher', () => {
    // Mit den Tempogrenzen allein kommt eine zu schnelle Pause kaum vor, deshalb die Pausengrenze selbst verschieben.
    const r = { ...analyse([[1, 340], [1, I], [0.4, 400], [1, I], [0.4, 400], [1, I], [0.5, 340]]), minRestPaceSec: 401 }
    expect(bild({ r }).notizen).toEqual(['Einlaufen kurz (1 km, mindestens 1,5 km)', 'Auslaufen kurz (0,5 km, mindestens 1 km)',
      'Pausen zu schnell, mehr Erholung einplanen'])
  })
  it('Ziel ist die Vorgabe des Plans, wenn der Abgleich nichts eindeutig findet', () => {
    const b = bild({ match: match({ ergebnisStatus: 'unsicher', status: 'missed', foundReps: 0, reps: [], segments: [seg(2, 3, false)], targetPaceSec: I + 10 }) })
    expect(b.zeilen.map(z => z.rolle)).toEqual(ALLE)
    expect(b.zeilen[3]).toMatchObject({ abstand: 0, wertung: 'Zieltempo erreicht' })
    expect(b.ziel).toBe(`4 Belastungen, Vorgabe ${formatPace(I + 10)} /km.`)
  })
  it('neutral, wenn die Uhr dem Ergebnis widerspricht', () => {
    const daneben = { status: 'missed' as const, foundReps: 0, reps: [], segments: [] }
    expect(rollen({ match: match({ ...daneben, ergebnisStatus: 'nicht_gelaufen' }) })).toEqual(NEUTRAL)
    expect(rollen({ korrektur: { art: 'locker' } })).toEqual(NEUTRAL)
    expect(rollen({ korrektur: { art: 'intervalle', anzahl: 6 } })).toEqual(NEUTRAL)
    expect(rollen({ classification: block })).toEqual(NEUTRAL)                       // oben „1 Intervall“
    expect(bild({ korrektur: { art: 'locker' } })).toMatchObject({ ziel: null, notizen: [] })
    expect(rollen({ korrektur: { art: 'intervalle', anzahl: 4 } })).toEqual(ALLE)
    expect(rollen({ korrektur: { art: 'intervalle' } })).toEqual(ALLE)
  })
  it('Testlauf: Rollen ohne Zieltempo; nur lockere Runden bleiben Runden', () => {
    const b = bild({ test: true })
    expect(b.zeilen.map(z => z.rolle)).toEqual(ALLE)
    expect(b.zeilen.every(z => z.abstand === null && z.wertung === null) && b.ziel === null).toBe(true)
    expect(new Set(bild({ r: analyse([[2, 340], [1, 345], [3, 350]]) }).zeilen.map(z => z.rolle))).toEqual(new Set(['Runde']))
  })
  it('bloecke: zählende und entfernte Blöcke, zeitlich sortiert', () => {
    const m = match({ segments: [{ ...seg(2, 3), startSec: 700.4, endSec: 941 }, { ...seg(3, 4, false), startSec: 1100, endSec: 1300 }] })
    expect(bloecke(m, null, [{ start: 90, dauer: 60 }])).toEqual([{ start: 90, dauer: 60 }, { start: 700, dauer: 241 }])
    expect(bloecke(null, null, undefined)).toEqual([])
  })
})
