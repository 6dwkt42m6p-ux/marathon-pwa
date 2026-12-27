// Inhalt: Auswertung einer Einheit — Ergebnis mit Belegen und Korrektur, Verlauf, Belastungen, Einteilung, Puls, Runden.
// Einstieg: default export Auswertung (Lauf, Radfahrt, Wanderung).
// Regeln: nur Anzeige; Rechnungen in lib/ und components/useLaufAnalyse, Texte in lib/einheitAuswertung.

import type { ReactNode } from 'react'
import Anteil from '../bausteine/Anteil'
import Knopf from '../bausteine/Knopf'
import Linie from '../bausteine/Linie'
import Mehr from '../bausteine/Mehr'
import Korrektur from './Korrektur'
import { dauer } from '../bausteine/format'
import { useLaufAnalyse } from '../../components/useLaufAnalyse'
import { executionSlot, planCheck, type TestRunResult } from '../../components/RunDetail'
import { bewerteAktivitaet, type BewertungEingabe } from '../../components/analysis/bewertung'
import { dataQualityScore, executionBadgeParts } from '../../lib/analytics'
import { abschnitte, belege, bloecke, einfach, ergebnis, erkanntText, runden, zonenZeit } from '../../lib/einheitAuswertung'
import { zahl } from '../../lib/einheitText'
import { isOpenOutcome, type PlanMatchResult } from '../../lib/strava/planMatch'
import type { WorkoutClassification } from '../../lib/strava'
import { type Korrektur as Angabe } from '../../lib/strava/labels'
import { formatPace, type RideAnalysis, type RunAnalysis, type WorkoutLapAnalysis } from '../../lib/vdot'

interface Props extends BewertungEingabe { testRuns: Record<string, TestRunResult> | undefined }

const ZONEN = ['Regeneration', 'Grundlage', 'Marathon', 'Schwelle', 'Maximal']
const zonenName = (code: string | null) => code ? `Pulszone ${code[1]}, ${ZONEN[Number(code[1]) - 1]}` : ''
const minuten = (sek: number) => `${Math.floor(sek / 60)}:${String(Math.round(sek % 60)).padStart(2, '0')}`
const abstand = (s: number | null) => s == null ? '–' : s === 0 ? '±0 s' : `${s > 0 ? '+' : '−'}${Math.abs(s)} s`
const PUNKTE = 80
const TEMPO_SCHRITTE = [15, 30, 60, 120, 300]

export default function Auswertung({ testRuns, ...eingabe }: Props) {
  const { act } = eingabe
  const bewertung = bewerteAktivitaet(eingabe)
  if (act.actType === 'ride' && bewertung.analysis) return <Rad a={bewertung.analysis as RideAnalysis} sek={act.durationSec} />
  if (act.actType !== 'run' || !bewertung.analysis) {
    return (
      <>
        <h3>Aerobe Zusatzbelastung</h3>
        <p>{zahl(act.distanceKm)} km mit {act.elevationM} Höhenmetern. Wandern stärkt die Grundlagenausdauer, Höhenmeter fordern Herz und Kreislauf.</p>
      </>
    )
  }
  return <Lauf {...eingabe} testRuns={testRuns} bewertung={bewertung} a={bewertung.analysis as RunAnalysis} />
}

function Zeilen({ zeilen }: { zeilen: [string, ReactNode][] }) {
  return <dl className="mc-zeilen">{zeilen.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}

function Rad({ a, sek }: { a: RideAnalysis; sek: number }) {
  return (
    <>
      <h3>{einfach(a.verdict)}</h3>
      <p>{einfach(a.note)}</p>
      <Zeilen zeilen={[
        ['Pulsbereich', einfach(a.hrZone)],
        ['Dauer', dauer(sek)],
        ...(a.speedKmh > 0 ? [['Tempo', `${zahl(a.speedKmh)} km/h`] as [string, string]] : []),
        ['Entspricht einem Lauf von', `etwa ${a.runEquivMin} min`],
        ['Nutzen', a.trainingBenefit],
      ]} />
    </>
  )
}

function Lauf({ testRuns, bewertung, a, ...eingabe }: Props & { bewertung: ReturnType<typeof bewerteAktivitaet>; a: RunAnalysis }) {
  const { act, effectiveVdot, settings, syncedThreshold } = eingabe
  const { plannedSession, deviation } = bewertung
  const d = useLaufAnalyse({ act, vdot: effectiveVdot, testRuns, struktur: plannedSession?.struktur_daten ?? null, ausCache: true })
  const { streams, planMatch, classification, korrektur, testRun } = d
  const ohneTempo = !(act.paceSec > 0)   // Laufband ohne Strecke: jede Tempo-Bewertung wäre erfunden
  const verdict = ohneTempo ? 'Kein Tempo gemessen' : a.verdict
  const e = ergebnis({
    match: planMatch, korrektur, classification, testText: testRun?.text ?? null, geladen: !!streams,
    mitVorgabe: !!d.plannedStruktur, verdict, note: ohneTempo ? 'Zu diesem Lauf fehlt die Strecke.' : a.note,
  })
  const checks = plannedSession ? planCheck(plannedSession, act, classification, a, planMatch, !!korrektur || ohneTempo) : []
  const guete = planMatch ? executionBadgeParts(planMatch.execution) : null
  const slot = planMatch ? null : executionSlot(classification, testRuns, act, d.runVdot, streams)
  const erkannt = erkanntText(classification)
  // Ob die Belastungen zum Plan passen, sagt das Ergebnis oben; „plangemäß“ meint nur Art und Strecke.
  const kommentar = !deviation || deviation.badge === 'frei' || (deviation.badge === 'plangemäß' && (d.plannedStruktur || korrektur))
    ? null : deviation.coachComment
  const trifft = planMatch?.status === 'found' || planMatch?.status === 'partial'
  const mittelt = trifft || (!!korrektur && korrektur.art !== 'locker')
  // Nach einer Korrektur zählen nur die Belastungen, die zu ihr gehören, nicht die Suche nach der geplanten Einheit.
  const gezeigt = korrektur && !(trifft && planMatch!.reps.length) ? null : planMatch

  return (
    <>
      <div className={`mc-ergebnis mc-ergebnis-${e.art}`}>
        <h3>{e.titel}</h3>
        <p>{e.satz}</p>
        {belege(planMatch).map(b => <p key={b} className="mc-m">{b}</p>)}
        {planMatch && !trifft && erkannt && !korrektur && <p className="mc-m">Automatisch erkannt: {erkannt}.</p>}
      </div>
      {!streams && (
        <Knopf zweit disabled={d.loadingStream} onClick={d.loadStreams}>{d.loadingStream ? 'Lädt…' : 'Verlauf laden und auswerten'}</Knopf>
      )}
      {d.streamErr && <div role="alert" className="mc-hinweis">{verstaendlich(d.streamErr)}</div>}
      <Korrektur key={act.id} id={act.id} korrektur={korrektur} unsicher={planMatch?.ergebnisStatus === 'unsicher'}
        bloecke={bloecke(planMatch, classification, korrektur?.ohne)}
        vorschlag={planMatch?.foundReps || planMatch?.plannedReps || classification?.intervalBlocks.length || null} />

      {streams && <Verlauf d={d} match={gezeigt} />}

      {gezeigt && <Belastungen match={gezeigt} />}
      {!gezeigt && !trifft && classification && erkannt && <Bloecke c={classification} />}
      {guete && <Guete titel={guete.label} inZiel={guete.timeInTargetPct} abfall={guete.showFadeCv ? guete.repFadePct : null} streuung={guete.showFadeCv ? guete.splitCvPct : null} />}
      {slot?.kind === 'execution' && <p className="mc-m">{gueteText(`${slot.label}. ${slot.detail}`)}</p>}
      {planMatch && !korrektur && classification && erkannt && (
        <Mehr text="Automatische Erkennung zeigen"><Bloecke c={classification} /></Mehr>
      )}

      {streams && <Einteilung streams={streams} lthr={syncedThreshold?.lthr ?? null} maxHr={settings.maxHr} restHr={settings.restHr} />}

      <h3>Tempo und Puls</h3>
      {e.titel !== einfach(verdict) && !testRun && !ohneTempo && (
        mittelt ? <p className="mc-m">Das Durchschnittstempo mischt Einlaufen und Belastungen. Entscheidend sind die einzelnen Belastungen.</p>
          : !korrektur && !(streams && a.strideDetected) && <p>{einfach(a.verdict)}. {einfach(a.note)}</p>
      )}
      <Zeilen zeilen={[
        ...(ohneTempo ? [['Ø Tempo', '–'] as [string, string]] : [
          ['Ø Tempo', <>{act.paceFmt} /km{!korrektur && <small>{einfach(a.zoneName)}</small>}</>] as [string, ReactNode],
          (a.adjPaceSec
            ? ['Auf normale Temperatur umgerechnet', `${formatPace(a.adjPaceSec)} /km`]
            : ['Abstand zur Mitte des lockeren Tempos', `${abstand(a.devSec)} je km`]) as [string, string]]),
        ...(act.tempC !== undefined ? [['Temperatur', `${Math.round(act.tempC)} °C`] as [string, string]] : []),
        ['Ø Puls', act.avgHr ? <>{Math.round(act.avgHr)}<small>{zonenName(a.hrZone)}</small></> : '–'],
        ['Höchster Puls', act.maxHr ? <>{Math.round(act.maxHr)}<small>{a.maxHrZone && `${zonenName(a.maxHrZone)} · ${a.maxHrPct} % ${a.hrBasis === 'LTHR' ? 'des Schwellenpulses' : 'der Pulsreserve'}`}</small></> : '–'],
      ]} />
      {a.tempNote && !ohneTempo && <p className="mc-m">{einfach(a.tempNote)}</p>}
      {a.hrNote && !a.strideDetected && !mittelt && !korrektur && !ohneTempo && <p className="mc-m">{einfach(a.hrNote)}</p>}

      {(checks.length > 0 || kommentar) && (
        <>
          <h3>Vergleich mit dem Plan</h3>
          {kommentar && <p>{einfach(kommentar)}</p>}
          <ul className="mc-liste">{checks.map(c => <li key={c.text}>{einfach(c.text)}</li>)}</ul>
        </>
      )}

      {(act.workoutType ?? 0) > 1 && (
        <>
          <h3>Runden der Uhr</h3>
          {!d.lapData && <Knopf zweit disabled={d.loadingLaps} onClick={() => d.loadLaps(d.runVdot)}>{d.loadingLaps ? 'Lädt…' : 'Runden laden'}</Knopf>}
          {d.lapErr && <div role="alert" className="mc-hinweis">{verstaendlich(d.lapErr)}</div>}
          {d.lapData && <Runden r={d.lapData} match={planMatch} korrektur={korrektur} classification={classification} test={!!testRun} />}
        </>
      )}

      {streams && <Messdaten streams={streams} />}
    </>
  )
}

const verstaendlich = (t: string) => t
  .replace('Strava-Rate-Limit erreicht — bitte in ein paar Minuten erneut versuchen.', 'Strava lässt gerade keine weiteren Abrufe zu. Bitte in ein paar Minuten erneut versuchen.')
  .replace('Stream-Daten', 'Verlaufsdaten').replace('Lap-Daten', 'Runden').replace('Laps', 'Runden').replace('Lap-Taste', 'Rundentaste').replace(' — ', ', ')

const gueteText = (t: string) => t.replace(/(\d)\.(\d)/g, '$1,$2').replace(/%/g, ' %').replace(' · Fade ', ', Tempoverlust zum Ende ')
  .replace(' · CV ', ', Streuung ').replace(' (Einzelmessung — Fade/CV nicht ermittelbar)', '')

function Guete({ titel, inZiel, abfall, streuung }: { titel: string; inZiel: number; abfall: number | null; streuung: number | null }) {
  return (
    <>
      <Zeilen zeilen={[
        ['Ausführung', titel],
        ['Im Zieltempo', `${zahl(inZiel)} %`],
        ...(abfall != null ? [['Tempoverlust zum Ende', `${zahl(abfall)} %`] as [string, string]] : []),
        ...(streuung != null ? [['Streuung', `${zahl(streuung)} %`] as [string, string]] : []),
      ]} />
      <Mehr text="Was heißt das?">
        <p className="mc-m">Im Zieltempo: Anteil der Belastungen, die nicht deutlich langsamer als vorgegeben waren. Tempoverlust: wie viel langsamer
          das letzte Drittel gegenüber dem ersten war. Streuung: wie stark die Belastungen voneinander abweichen.</p>
      </Mehr>
    </>
  )
}

function Verlauf({ d, match }: { d: ReturnType<typeof useLaufAnalyse>; match: PlanMatchResult | null }) {
  const teile = abschnitte(d.streams!, PUNKTE)
  if (!teile.length) return null
  const paces = teile.flatMap(t => t.paceSec ? [t.paceSec] : []).sort((x, y) => x - y)
  // Gehpausen würden die Skala bestimmen und das eigentliche Tempo flachdrücken.
  const langsam = (paces[Math.floor(paces.length / 2)] ?? 0) * 1.4
  const km = (t: { km: number }) => `${zahl(t.km)} km`
  const gesamt = teile[teile.length - 1].km
  return (
    <>
      <h3>Tempo</h3>
      <Linie name="Tempo über die Strecke" umgekehrt schritte={TEMPO_SCHRITTE} format={formatPace} leer="Keine Tempodaten."
        punkte={teile.filter(t => t.paceSec).map(t => ({ wert: Math.min(t.paceSec!, langsam), achse: km(t), text: `${km(t)}: ${formatPace(t.paceSec!)} /km${t.hr ? `, Puls ${Math.round(t.hr)}` : ''}` }))} />
      {match && match.segments.length > 0 && (
        <div className="mc-lage" role="img" aria-label={`Lage der Belastungen: ${match.segments.map(s => `Kilometer ${zahl(s.startKm)} bis ${zahl(s.endKm)}`).join(', ')}`}>
          {match.segments.map((s, i) => (
            <span key={i} className={s.found ? 'gefunden' : undefined}
              style={{ left: `${s.startKm / gesamt * 100}%`, width: `${Math.max((s.endKm - s.startKm) / gesamt * 100, 0.8)}%` }} />
          ))}
        </div>
      )}
      {teile.some(t => t.hr) && (
        <div className="mc-puls">
          <h3>Puls</h3>
          <Linie name="Puls über die Strecke" format={zahl} leer="Keine Pulsdaten."
            punkte={teile.filter(t => t.hr).map(t => ({ wert: t.hr!, achse: km(t), text: `${km(t)}: Puls ${Math.round(t.hr!)}` }))} />
        </div>
      )}
    </>
  )
}

interface Reihe { name: string; tempo: number; delta?: number | null; puls?: number | null; zusatz?: string }

function Tabelle({ reihen, mitAbstand }: { reihen: Reihe[]; mitAbstand: boolean }) {
  return (
    <table className="mc-vergleich mc-belastungen">
      <thead><tr><th scope="col">Nr.</th><th scope="col">Länge</th><th scope="col">Tempo</th>{mitAbstand && <th scope="col">Abstand</th>}<th scope="col">Puls</th></tr></thead>
      <tbody>
        {reihen.map((r, i) => (
          <tr key={i}>
            <th scope="row">{i + 1}</th>
            <td>{r.name}{r.zusatz && <small>{r.zusatz}</small>}</td>
            <td className="mc-n">{r.tempo > 0 ? formatPace(r.tempo) : '–'}</td>
            {mitAbstand && <td className="mc-n">{abstand(r.delta ?? null)}</td>}
            <td className="mc-n">{r.puls ? Math.round(r.puls) : '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const laenge = (m: number | null | undefined, sek: number) => m ? m >= 1500 ? `${zahl(m / 1000)} km` : `${Math.round(m)} m` : `${minuten(sek)} min`

function Belastungen({ match }: { match: PlanMatchResult }) {
  const reihen: Reihe[] = match.segments.length
    ? match.segments.map(s => ({
      name: laenge(s.distanceM, s.durationSec), tempo: s.paceSec, delta: s.deltaSec, puls: s.avgHr,
      zusatz: `${minuten(s.durationSec)} min, ab km ${zahl(s.startKm)}${s.found ? '' : match.korrektur || isOpenOutcome(match) ? ', zählt nicht' : ', verfehlt'}`,
    }))
    : match.reps.map(r => ({ name: laenge(r.distanceM, r.durationSec), tempo: r.paceSec, delta: r.deltaSec, puls: r.avgHr, zusatz: r.distanceM ? `${minuten(r.durationSec)} min` : undefined }))
  if (!reihen.length) return null
  return (
    <>
      <div className="mc-zwischen"><h3>Belastungen</h3>{match.targetPaceSec > 0 && <span className="mc-m">Vorgabe {formatPace(match.targetPaceSec)} /km</span>}</div>
      <Tabelle reihen={reihen} mitAbstand />
    </>
  )
}

function Bloecke({ c }: { c: WorkoutClassification }) {
  const gruppen: [string, Reihe[]][] = [
    ['Strides', c.strides.map(s => ({ name: laenge(s.distanceM, s.durationSec), tempo: s.peakSpeedMs > 0 ? 1000 / s.peakSpeedMs : 0, zusatz: `${Math.round(s.durationSec)} s, Spitzentempo` }))],
    ['Intervalle', c.intervalBlocks.map(b => ({ name: laenge(b.distanceM, b.durationSec), tempo: b.avgPaceSec, puls: b.avgHr, zusatz: `${minuten(b.durationSec)} min` }))],
    ['Tempoblöcke', c.tempoBlocks.map(b => ({
      name: laenge(b.distanceM, b.durationSec), tempo: b.avgPaceSec, puls: b.avgHr,
      zusatz: `${minuten(b.durationSec)} min${b.paceDeviation ? `, am Ende ${zahl(Math.abs(b.paceDeviation))} % ${b.paceDeviation > 0 ? 'langsamer' : 'schneller'}` : ''}`,
    }))],
  ]
  return <>{gruppen.filter(([, r]) => r.length).map(([titel, r]) => <div key={titel}><h3>{titel}</h3><Tabelle reihen={r} mitAbstand={false} /></div>)}</>
}

function Einteilung({ streams, lthr, maxHr, restHr }: { streams: NonNullable<ReturnType<typeof useLaufAnalyse>['streams']>; lthr: number | null; maxHr: number; restHr: number }) {
  const haelften = abschnitte(streams, 2)
  const zonen = zonenZeit(streams, { lthr, maxHr, restHr })
  return (
    <>
      {haelften.length === 2 && haelften.every(h => h.paceSec) && (
        <>
          <h3>Einteilung</h3>
          <Zeilen zeilen={haelften.map((h, i) => [i ? 'Zweite Hälfte' : 'Erste Hälfte',
            <>{formatPace(h.paceSec!)} /km{h.hr ? <small>Puls {Math.round(h.hr)}</small> : null}</>])} />
        </>
      )}
      {zonen && (
        <>
          <h3>Zeit in den Pulszonen</h3>
          <Anteil name="Zeit in den Pulszonen" teile={zonen.map((wert, i) => ({ name: ZONEN[i], wert, farbe: `mc-z${i + 1}` }))} />
          <ul className="mc-legendeliste">
            {zonen.map((sek, i) => (
              <li key={i}><i className={`mc-z${i + 1}`} /><span>{i + 1} {ZONEN[i]}</span><span className="mc-n">{sek === 0 ? '–' : sek < 60 ? '< 1 min' : dauer(sek)}</span></li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function Runden({ r, ...rest }: { r: WorkoutLapAnalysis; match: PlanMatchResult | null; korrektur: Angabe | null; classification: WorkoutClassification | null; test: boolean }) {
  if (r.isAutoSplit) return <p className="mc-m">Die Uhr hat nur automatische Kilometer-Runden gespeichert. Für eigene Runden drück beim Laufen die Rundentaste.</p>
  const { zeilen, ziel, notizen } = runden({ r, ...rest })
  const mitAbstand = zeilen.some(x => x.abstand != null)
  return (
    <>
      {ziel && <p>{ziel}</p>}
      {(notizen.length > 0 || mitAbstand) && <p className="mc-m">{[...notizen, ...(mitAbstand ? ['Abstand in Sekunden je km'] : [])].join('. ')}.</p>}
      <table className="mc-vergleich mc-belastungen">
        <thead><tr><th scope="col">Nr.</th><th scope="col">Runde</th><th scope="col">Tempo</th>{mitAbstand && <th scope="col">Abstand</th>}<th scope="col">Puls</th></tr></thead>
        <tbody>
          {r.laps.map((l, i) => (
            <tr key={i}>
              <th scope="row">{l.idx}</th>
              <td>{zeilen[i].rolle}<small>{l.distKm.toLocaleString('de-DE')} km{zeilen[i].wertung && `, ${zeilen[i].wertung}`}</small></td>
              <td className="mc-n">{l.paceFmt}</td>
              {mitAbstand && <td className="mc-n">{abstand(zeilen[i].abstand)}</td>}
              <td className="mc-n">{l.avgHr ? Math.round(l.avgHr) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Messdaten({ streams }: { streams: NonNullable<ReturnType<typeof useLaufAnalyse>['streams']> }) {
  const q = dataQualityScore(streams)
  return <p className="mc-m">Messdaten {q.reliability} ({Math.round(q.score)} von 100){q.flags.length ? `: ${q.flags.map(einfach).join(', ')}` : ''}</p>
}
