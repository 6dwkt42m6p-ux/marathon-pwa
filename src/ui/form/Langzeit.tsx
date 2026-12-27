// Inhalt: Langzeittrends — Effizienz, Ermüdungsresistenz, Stride-Tempo, Umfang, Ausdauerstunden, Überlastung,
//   Vorgaben und Stagnation.
// Regeln: nur Anzeige; alle Werte aus useAnalysisData (lib/), Reihen aus lib/verlauf.

import type { ReactNode } from 'react'
import Karte from '../bausteine/Karte'
import Kennzahl from '../bausteine/Kennzahl'
import Linie from '../bausteine/Linie'
import Balken from '../bausteine/Balken'
import Anteil from '../bausteine/Anteil'
import Mehr from '../bausteine/Mehr'
import Fehlergrenze from '../shell/Fehlergrenze'
import { zahl } from '../../lib/einheitText'
import { formatPace } from '../../lib/vdot'
import { wochenReihe } from '../../lib/verlauf'
import { localISODate, MIN_TREND_EFFORT_RUNS } from '../../lib/strava'
import type { DurabilitySignalTrend } from '../../lib/durability'
import type { AnalysisData } from '../../components/analysis/useAnalysisData'
import { isoWeek } from '../../components/analysis/helpers'
import { komma, kurz, vorzeichen } from './texte'

type P = { d: AnalysisData }
const PFEIL = { '↑': 'steigt', '↓': 'sinkt', '→': 'stabil' }

function Effizienz({ d }: P) {
  const { efTrend: ef, trend } = d
  const hf = trend?.easyHrTrend
  return (
    <Karte titel="Effizienz">
      {!ef ? <p>Dafür braucht es mindestens vier lockere Läufe mit Puls aus zwei Wochen.</p>
        : ef.noHrData ? <p>Ohne Pulsmessung lässt sich die Effizienz nicht berechnen.</p> : (
          <>
            <p>Effizienz {PFEIL[ef.direction]} ({vorzeichen(ef.deltaPct ?? 0)} %). Mehr Meter je Herzschlag sind besser.</p>
            <Linie name="Effizienz lockerer Läufe je Woche" format={w => komma(w, 2)}
              leer="Für einen Verlauf braucht es zwei Wochen."
              punkte={ef.weekly.map(w => ({
                wert: w.efSmooth, achse: kurz(w.weekStart),
                text: `Woche ab ${kurz(w.weekStart)}: ${komma(w.efMedian, 2)} Meter je Herzschlag, ${w.runCount === 1 ? '1 Lauf' : `${w.runCount} Läufe`}`,
              }))} />
          </>
        )}
      <Mehr>
        {ef && !ef.noHrData && <p className="mc-m">Früher {komma(ef.earlyEf!, 3)}, zuletzt {komma(ef.recentEf!, 3)} (8 Wochen, Gelände und Hitze bereinigt).</p>}
        {hf && <p className="mc-m">Puls bei lockeren Läufen: früher {zahl(hf.earlyAvgHr)}, zuletzt {zahl(hf.recentAvgHr)} ({vorzeichen(hf.deltaBpm)}).</p>}
        {trend && !trend.insufficientEffortRuns ? (
          <p className="mc-m">VDOT-Trend über 8 Wochen: {trend.label}, aus {trend.nEarly + trend.nRecent} zügigen Läufen ({trend.nEarly} → {trend.nRecent}).
            {trend.fromTraining && ' Aus Trainingsläufen; genauer nach Wettkampf oder Tempoeinheiten.'}</p>
        ) : <p className="mc-m">Ein VDOT-Trend braucht mindestens {MIN_TREND_EFFORT_RUNS} zügige Läufe in jeder 4-Wochen-Hälfte.</p>}
      </Mehr>
    </Karte>
  )
}

function Signal({ name, signal }: { name: string; signal: DurabilitySignalTrend | null }) {
  return (
    <>
      <h3>{name}</h3>
      {!signal ? <p className="mc-m">Zu wenige lange Läufe.</p> : (
        <>
          <p className="mc-m">{signal.direction === '↓' ? 'Wird besser' : signal.direction === '↑' ? 'Wird schlechter' : 'Stabil'}:
            zuletzt {zahl(signal.recentAvg)} %, früher {zahl(signal.earlyAvg)} %.</p>
          <Linie name={`${name} je langem Lauf`} format={w => `${zahl(w)} %`} leer="Zu wenige lange Läufe."
            punkte={signal.series.map(([t, wert], i) => ({
              wert, achse: `Lauf ${i + 1}`,
              text: `Langer Lauf ${i + 1} (Tag ${Math.round(t)}): ${zahl(wert)} %`,
            }))} />
        </>
      )}
    </>
  )
}

function Ermuedung({ d }: P) {
  const t = d.durTrend
  return (
    <Karte titel="Ermüdungsresistenz">
      {!t || !t.nLongruns || !(t.drift || t.fade) ? (
        <p>Dafür braucht es drei lange Läufe (ab 75 min oder 18 km) mit geladenen Messdaten.</p>
      ) : (
        <>
          <Signal name="Pulsanstieg bei gleichem Tempo" signal={t.drift} />
          <Mehr text="Tempoverlust in der zweiten Hälfte"><Signal name="Tempoverlust" signal={t.fade} /></Mehr>
        </>
      )}
    </Karte>
  )
}

function Strides({ d }: P) {
  const reihe = d.strideTrend ?? []
  return (
    <Karte titel="Stride-Tempo">
      <Linie name="Schnellstes Stride-Tempo je Woche" format={formatPace} umgekehrt
        leer="Dafür braucht es Strides aus mindestens zwei Wochen."
        punkte={reihe.map(w => ({
          wert: w.bestPeakPaceSec, achse: kurz(w.weekStart),
          text: `Woche ab ${kurz(w.weekStart)}: ${formatPace(w.bestPeakPaceSec)} /km, ${w.strideCount} Strides`,
        }))} />
      {reihe.length >= 2 && (
        <Mehr text="Anzahl je Woche">
          <Balken name="Strides je Woche" format={zahl} leer="Keine Strides."
            saeulen={reihe.map(w => ({ wert: w.strideCount, achse: kurz(w.weekStart), text: `Woche ab ${kurz(w.weekStart)}: ${w.strideCount} Strides` }))} />
        </Mehr>
      )}
    </Karte>
  )
}

function Umfang({ d }: P) {
  const { weeklyStats, planWeekMap } = d
  const reihe = (n: number) => wochenReihe(weeklyStats, n, weekStart => ({ weekStart, actualKm: 0, runs: 0, avgHr: null, elevationM: 0, avgPaceSec: null }))
  const balken = (n: number) => (
    <Balken name={`Laufkilometer der letzten ${n} Wochen, Rahmen geplant`} format={zahl} leer="Noch keine Läufe."
      saeulen={reihe(n).map(w => {
        const soll = planWeekMap.get(localISODate(w.weekStart))
        return {
          wert: w.actualKm, soll, achse: kurz(w.weekStart),
          text: `${isoWeek(w.weekStart)}: ${zahl(w.actualKm)} km gelaufen${soll == null ? '' : `, ${zahl(soll)} km geplant`}`,
        }
      })} />
  )
  const gesamt = weeklyStats.reduce((s, w) => s + w.actualKm, 0)
  const spitze = [...weeklyStats].sort((a, b) => b.actualKm - a.actualKm)[0]
  return (
    <Karte titel="Wochenumfang Laufen">
      {balken(12)}
      <p className="mc-m">Fläche gelaufen, Rahmen geplant.</p>
      {weeklyStats.length > 0 && (
        <Mehr text="Jahr und Wochentabelle">
          <div className="mc-drei">
            <Kennzahl wert={zahl(gesamt / weeklyStats.length)} name="km je Woche" zusatz="in aktiven Wochen" />
            <Kennzahl wert={zahl(spitze.actualKm)} name="Höchste Woche" zusatz={isoWeek(spitze.weekStart)} />
            <Kennzahl wert={String(Math.round(gesamt))} name="km gesamt" zusatz={`${weeklyStats.length} aktive Wochen`} />
          </div>
          {balken(52)}
          <table className="mc-vergleich">
            <thead><tr><th>Woche</th><th>km</th><th>Plan</th><th>Läufe</th><th>Pace</th><th>Puls</th></tr></thead>
            <tbody>
              {reihe(12).reverse().map(w => (
                <tr key={localISODate(w.weekStart)}>
                  <th scope="row">{isoWeek(w.weekStart)}</th>
                  <td>{zahl(w.actualKm)}</td>
                  <td>{planWeekMap.has(localISODate(w.weekStart)) ? zahl(planWeekMap.get(localISODate(w.weekStart))!) : '—'}</td>
                  <td>{w.runs}</td>
                  <td>{w.avgPaceSec ? formatPace(w.avgPaceSec) : '—'}</td>
                  <td>{w.avgHr ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Mehr>
      )}
    </Karte>
  )
}

function Stunden({ d }: P) {
  const { sportWeekly, weekStats, allActs } = d
  const reihe = wochenReihe(sportWeekly, 12, weekStart => ({ weekStart, runKm: 0, rideKm: 0, hikeKm: 0, runH: 0, rideH: 0, hikeH: 0 }))
  const summe = (f: (w: typeof reihe[number]) => number) => sportWeekly.reduce((s, w) => s + f(w), 0)
  const sport = [
    { name: 'Laufen', wert: summe(w => w.runH), km: summe(w => w.runKm), farbe: 'mc-z3' },
    { name: 'Rad', wert: summe(w => w.rideH), km: summe(w => w.rideKm), farbe: 'mc-z2' },
    { name: 'Wandern', wert: summe(w => w.hikeH), km: summe(w => w.hikeKm), farbe: 'mc-zrest' },
  ].filter(s => s.wert > 0)
  const wanderungen = allActs.filter(a => a.actType === 'hike')
  const { run, ride, hike, swim } = weekStats
  return (
    <Karte titel="Ausdauerstunden">
      <Balken name="Stunden Laufen, Rad und Wandern je Woche" format={zahl} leer="Noch keine Einheiten."
        saeulen={reihe.map(w => ({
          wert: w.runH + w.rideH + w.hikeH, achse: kurz(w.weekStart),
          text: `${isoWeek(w.weekStart)}: ${zahl(w.runH + w.rideH + w.hikeH)} h (Laufen ${zahl(w.runH)}, Rad ${zahl(w.rideH)}, Wandern ${zahl(w.hikeH)})`,
        }))} />
      <p className="mc-m">Diese Woche: {run.count === 1 ? '1 Lauf' : `${run.count} Läufe`}, {run.elevationM} Höhenmeter
        {ride.count > 0 && ` · Rad ${zahl(ride.km)} km, ${zahl(ride.durationSec / 3600)} h`}
        {hike.count > 0 && ` · Wandern ${zahl(hike.km)} km, ${hike.elevationM} Höhenmeter`}
        {swim.count > 0 && ` · Schwimmen ${zahl(swim.km)} km`}</p>
      {sport.length > 0 && (
        <Mehr text="Nach Sportart, letztes Jahr">
          <Anteil name="Stunden nach Sportart" teile={sport} />
          <ul className="mc-legendeliste">
            {sport.map(s => (
              <li key={s.name}>
                <i className={s.farbe} /><span>{s.name}</span>
                <span className="mc-m">{Math.round(s.km)} km</span><span className="mc-n">{Math.round(s.wert)} h</span>
              </li>
            ))}
          </ul>
          {wanderungen.length > 0 && (
            <p className="mc-m">{wanderungen.length === 1 ? '1 Wanderung' : `${wanderungen.length} Wanderungen`}, zusammen {Math.round(wanderungen.reduce((s, a) => s + a.distanceKm, 0))} km
              und {Math.round(wanderungen.reduce((s, a) => s + a.elevationM, 0))} Höhenmeter. Wandern zählt als lockere Zusatzbelastung.</p>
          )}
        </Mehr>
      )}
    </Karte>
  )
}

const RISIKO = {
  ok: 'Deine Belastung ist gut ausbalanciert.',
  underload: 'Du trainierst gerade weniger als gewohnt.',
  caution: 'Die letzten Tage waren viel. Beobachte, wie du dich fühlst.',
  high: 'Zu viel auf einmal. Nimm ein bis zwei Tage zurück.',
  insufficient: 'Dafür braucht es etwa vier Wochen Trainingsdaten.',
}

function Ueberlastung({ d }: P) {
  const i = d.injury
  return (
    <Karte titel="Überlastungswarnung">
      <p className={i?.riskLevel === 'high' || i?.riskLevel === 'caution' ? 'mc-verpflegung' : undefined}>{RISIKO[i?.riskLevel ?? 'insufficient']}</p>
      {i?.enoughData && (
        <>
          <dl className="mc-zeilen">
            {i.acwr != null && <div><dt>Letzte Woche zu letzten 4 Wochen</dt><dd>{komma(i.acwr, 2)}</dd></div>}
            {i.rampPerWeek != null && <div><dt>Änderung der Belastung je Woche</dt><dd>{vorzeichen(i.rampPerWeek)}</dd></div>}
          </dl>
          <Mehr>
            <p className="mc-m">Das Verhältnis (ACWR) liegt gut zwischen 0,8 und 1,3. Darüber wächst die akute Last schneller als gewohnt,
              ab 1,5 deutlich. Darunter verlierst du Trainingsreiz.</p>
          </Mehr>
        </>
      )}
    </Karte>
  )
}

const ADHAERENZ = {
  beating: 'Du läufst die Tempoeinheiten konstant schneller als vorgegeben.',
  missing: 'Du läufst die Tempoeinheiten konstant langsamer als vorgegeben.',
  on_target: 'Deine Tempoeinheiten liegen im Zielbereich.',
}

function Vorgaben({ d }: P) {
  const a = d.adherence
  if (!a) return null
  return (
    <Karte titel="Vorgaben getroffen">
      <p>{ADHAERENZ[a.status]}</p>
      <p className="mc-m">{a.reason}</p>
      {a.suggestedVdot != null && <p>Vorschlag: VDOT {zahl(a.suggestedVdot)} statt {zahl(a.currentVdot)}.</p>}
      <Mehr text="Einheiten im Vergleich">
        <p className="mc-m">Soll: Schwelle {a.tPaceFmt}, Intervall {a.iPaceFmt} /km</p>
        <dl className="mc-zeilen">
          {a.sessions.slice(0, 5).map((s, i) => (
            <div key={i}><dt>{s.date} {s.name}</dt><dd>{s.actualPaceFmt} statt {s.targetPaceFmt} ({vorzeichen(Math.round(s.deltaSec), 0)} s)</dd></div>
          ))}
        </dl>
      </Mehr>
    </Karte>
  )
}

function Stagnation({ d }: P) {
  const s = d.stagnation
  if (!s?.stagnating) return null
  return (
    <Karte titel="Stagnation">
      <p className="mc-verpflegung">{s.primaryCause}</p>
      <p className="mc-m">VDOT-Veränderung {vorzeichen(s.trendDelta)}, Ziel mindestens +0,3.</p>
      {s.causes.map((c, i) => <p key={i}><strong>{c.label}:</strong> {c.detail}</p>)}
      {s.recommendation && <p>{s.recommendation}</p>}
    </Karte>
  )
}

const KARTEN: ((p: P) => ReactNode)[] = [Effizienz, Ermuedung, Strides, Umfang, Stunden, Ueberlastung, Vorgaben, Stagnation]

export default function Langzeit({ d }: P) {
  return (
    <section className="mc-langzeit" aria-labelledby="mc-langzeit-titel">
      <h2 id="mc-langzeit-titel">Langzeit</h2>
      {d.analyticsLoading && <p className="mc-m" role="status">Lade Runden und Messdaten…</p>}
      {!d.analyticsLoading && d.analyticsPartial && (
        <p className="mc-m" role="status">{d.analyticsFetched} von {d.analyticsTotal} Einheiten ausgewertet; der Rest folgt beim nächsten Öffnen.</p>
      )}
      <div>{KARTEN.map((K, i) => <Fehlergrenze key={i}><K d={d} /></Fehlergrenze>)}</div>
    </section>
  )
}
