// Inhalt: Bereich Form — Leistung, Belastung, Tempi, Prognose, darunter Langzeit. Schmal drei Segmente, breit drei Spalten.
// Regeln: nur Anzeige; Rechnungen in lib/ (useAnalysisData, leistung, verlauf).

import { useMemo, type ReactNode } from 'react'
import Karte from '../bausteine/Karte'
import Knopf from '../bausteine/Knopf'
import Segment from '../bausteine/Segment'
import Pruefpunkte from '../bausteine/Pruefpunkte'
import Fehlergrenze from '../shell/Fehlergrenze'
import { useMedia, AB_BREIT } from '../shell/useMedia'
import { usePlanDaten } from '../shell/usePlanDaten'
import { pruefpunkte } from '../shell/pruefpunkte'
import { isoWoche } from '../shell/route'
import type { BereichProps } from '../shell/types'
import { useAnalysisData } from '../../components/analysis/useAnalysisData'
import { parseLoad, parsePerformance, rennLage, rennenVorbei, renntagsPrognose } from '../../lib/leistung'
import { ctlVerlauf, verlaufAbgleich } from '../../lib/verlauf'
import { ctlRising } from '../../lib/strava'
import { resolvePreRaceEnabled, resolveRaceTargets } from '../../lib/storage'
import Leistung from './Leistung'
import { Belastung, VerlaufKarte } from './Belastung'
import Intensitaet from './Intensitaet'
import { Tempi, Pulszonen } from './Tempi'
import Prognose from './Prognose'
import Langzeit from './Langzeit'
import './form.css'

const TEILE = [{ wert: 'form', text: 'Form' }, { wert: 'tempo', text: 'Tempo' }, { wert: 'prognose', text: 'Prognose' }] as const

const Sicher = ({ children }: { children: ReactNode }) => <Fehlergrenze>{children}</Fehlergrenze>

export default function Form(props: BereichProps) {
  const { settings, activitiesVersion, effectiveVdot, vdotSynchron, usingDefaultVdot, syncedFtp, syncedThreshold, route, gehe } = props
  const breit = useMedia(AB_BREIT)
  const teil = route.detail === 'tempo' || route.detail === 'prognose' ? route.detail : 'form'
  const d = useAnalysisData({ settings, effectiveVdot, syncedFtp, syncedThreshold })
  const plan = usePlanDaten(settings, activitiesVersion)

  const performance = parsePerformance(d.syncedPlan?.performance)
  const synced = parseLoad(d.syncedPlan?.load)
  const load = synced ?? (d.tsbData && { ...d.tsbData, ctl_run: null, ctl_other: null })
  const verlauf = useMemo(
    () => ctlVerlauf(plan.cached, syncedFtp ?? undefined, syncedThreshold ?? undefined),
    [plan.cached, syncedFtp, syncedThreshold],
  )
  const steigt = useMemo(
    () => ctlRising(plan.cached, syncedFtp ?? undefined, syncedThreshold ?? undefined),
    [plan.cached, syncedFtp, syncedThreshold],
  )

  const kurve = synced
    ? verlaufAbgleich(verlauf, synced.ctl, d.syncedPlan?.generatedAt)
    : { punkte: verlauf, geraet: false, abweichend: false }
  // Ein VDOT für Leistung, Tempi und Prognose: der Anker des Plans, sonst der allgemein gültige.
  const anker = performance?.anchor?.vdot
  const vdot = anker ?? effectiveVdot
  const synchron = anker != null || vdotSynchron
  const standardwert = anker == null && usingDefaultVdot

  const syncSettings = plan.data?.settings ?? null
  const punkte = pruefpunkte(plan.wochen, plan.acts, plan.rennen, settings, syncSettings)
  const letzterTest = Object.entries(d.syncedTestRuns ?? {})
    .flatMap(([id, t]) => { const a = d.allActs.find(x => String(x.id) === id); return a ? [{ datum: a.date, vdot: t.vdot }] : [] })
    .sort((a, b) => b.datum.getTime() - a.datum.getTime())[0] ?? null

  const ziele = resolveRaceTargets(syncSettings)
  const rennen = [
    { ziel: ziele.event2, datum: settings.raceDate2 },   // Hauptrennen zuerst
    ...(resolvePreRaceEnabled(settings.preRaceEnabled, syncSettings) ? [{ ziel: ziele.event1, datum: settings.raceDate1 }] : []),
  ].filter(r => !Number.isNaN(new Date(r.datum).getTime()))

  const leistung = (
    <Sicher>
      <Leistung performance={performance} vdot={vdot} vdotSynchron={synchron} standardwert={standardwert}
        naechsterTest={punkte.find(p => p.test)?.test ?? null} letzterTest={letzterTest} />
    </Sicher>
  )
  const intensitaet = d.hasStrava && <Sicher><Intensitaet intDist={d.intDist} /></Sicher>
  const tempi = <Sicher><Tempi vdot={vdot} vdotSynchron={synchron} standardwert={standardwert} /></Sicher>
  const zonen = <Sicher><Pulszonen threshold={syncedThreshold} maxHr={settings.maxHr} restHr={settings.restHr} /></Sicher>
  const renntag = renntagsPrognose(performance)
  const prognosen = rennen.map((r, i) => (
    <Sicher key={i}>
      <Prognose name={r.ziel.label} zielSec={r.ziel.sec} vdot={vdot} vorbei={rennenVorbei(r.datum)}
        ausPlan={renntag && r.ziel.distM >= 42000 && r.datum.slice(0, 10) === renntag.datum ? renntag : null}
        lage={rennLage({
          vdot, datum: r.datum, distM: r.ziel.distM, zielSec: r.ziel.sec, tsb: d.tsbData?.tsb ?? 0,
          ctlRising: steigt, paceFade: d.durTrend?.fade?.recentAvg ?? null, lowData: plan.cached.length < 10,
        })} />
    </Sicher>
  ))
  const langzeit = d.hasStrava ? <Langzeit d={d} /> : (
    <Karte titel="Keine Strava-Daten">
      <p>Verbinde Strava, um Belastung und Langzeittrends zu sehen.</p>
      <Knopf onClick={() => gehe({ bereich: 'profil' })}>Zum Profil</Knopf>
    </Karte>
  )

  if (breit) {
    return (
      <>
        <div className="mc-formraster">
          <div>{leistung}<Sicher><Belastung load={load} kurve={kurve} eigen={!!synced} /></Sicher></div>
          <div>{prognosen}{intensitaet}{zonen}</div>
          <div>{tempi}</div>
        </div>
        {langzeit}
      </>
    )
  }
  return (
    <>
      <Segment label="Ansicht" wert={teil} optionen={TEILE}
        onWahl={w => gehe({ bereich: 'form', detail: w === 'form' ? undefined : w }, true)} />
      {teil === 'form' && (
        <>
          {leistung}
          <Sicher><Belastung load={load} /></Sicher>
          <Sicher><VerlaufKarte kurve={kurve} seit={verlauf[0]?.datum} eigen={!!synced} /></Sicher>
          {intensitaet}
          {langzeit}
        </>
      )}
      {teil === 'tempo' && <>{tempi}{zonen}</>}
      {teil === 'prognose' && (
        <>
          {prognosen}
          <Pruefpunkte punkte={punkte} onWoche={montag => gehe({ bereich: 'plan', detail: isoWoche(montag) })} />
        </>
      )}
    </>
  )
}
