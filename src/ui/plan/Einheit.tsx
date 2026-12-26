// Inhalt: Inhalt einer Einheit — „Überblick“ und, wenn gelaufen, „Auswertung“ (bis T-348 das bisherige Lauf-Detail).

import { useState, type ReactNode } from 'react'
import Ablauf from '../bausteine/Ablauf'
import Segment from '../bausteine/Segment'
import { dauer, istWert } from '../bausteine/format'
import AktivitaetDetail from '../../components/analysis/AktivitaetDetail'
import { ablaufSegmente, klartext, schritte, zahl } from '../../lib/einheitText'
import { rolleVorgabeText } from '../../lib/plan'
import { computeAtlCtl } from '../../lib/strava'
import type { Eintrag } from '../../lib/planAnsicht'
import type { PlanDaten } from '../shell/usePlanDaten'
import type { BereichProps } from '../shell/types'

interface Props extends Pick<BereichProps, 'settings' | 'effectiveVdot' | 'syncedFtp' | 'syncedThreshold'> {
  eintrag: Eintrag
  daten: PlanDaten
  onGespeichert: () => void
  verschieben?: ReactNode
}

function Vergleich({ eintrag }: { eintrag: Eintrag }) {
  const { session: s, akt: a } = eintrag
  if (!a) return null
  const zeilen = [
    ['Strecke', s?.km != null ? `${zahl(s.km)} km` : '–', `${zahl(a.distanceKm)} km`],
    ['Dauer', s?.dauer || '–', dauer(a.durationSec)],
    ...(a.actType === 'run' && a.paceSec > 0 ? [['Ø Tempo', '–', `${a.paceFmt} /km`]] : []),
    ...(a.avgHr ? [['Ø Puls', '–', `${Math.round(a.avgHr)}`]] : []),
    ['Höhenmeter', '–', `${a.elevationM} m`],
  ]
  return (
    <table className="mc-vergleich">
      <thead><tr><th scope="col">Vergleich</th><th scope="col">Geplant</th><th scope="col">{a.actType === 'run' ? 'Gelaufen' : istWert(a)}</th></tr></thead>
      <tbody>
        {zeilen.map(([name, plan, ist]) => (
          <tr key={name}><th scope="row">{name}</th><td>{plan}</td><td className="mc-n">{ist}</td></tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Einheit({ eintrag, daten, onGespeichert, verschieben, settings, effectiveVdot, syncedFtp, syncedThreshold }: Props) {
  const [teil, setTeil] = useState<'ueberblick' | 'auswertung'>('ueberblick')
  const { session: s, akt } = eintrag
  return (
    <div className="mc-einheit">
      {akt && (
        <Segment label="Ansicht der Einheit" wert={teil} onWahl={setTeil}
          optionen={[{ wert: 'ueberblick', text: 'Überblick' }, { wert: 'auswertung', text: 'Auswertung' }]} />
      )}
      {akt && teil === 'auswertung' ? (
        <div className="mc-alt">
          <AktivitaetDetail act={akt} syncedPlan={daten.plan} mitAbweichung
            tsb={computeAtlCtl(daten.cached, syncedFtp ?? undefined, syncedThreshold ?? undefined).tsb}
            effectiveVdot={effectiveVdot} settings={settings} syncedThreshold={syncedThreshold}
            syncedTestRuns={daten.data?.testRuns} onNoteSaved={onGespeichert} />
        </div>
      ) : (
        <>
          {s && <Ablauf segmente={ablaufSegmente(s)} />}
          <Vergleich eintrag={eintrag} />
          {s && (
            <>
              <h3>Ablauf</h3>
              <ol className="mc-schritte">{schritte(s).map((t, i) => <li key={i}>{t}</li>)}</ol>
              <h3>Vorgaben</h3>
              <dl className="mc-vorgaben">
                <dt>Tempo und Puls</dt><dd>{klartext(s.vorgabe)}</dd>
                {s.rolle && <><dt>Rolle</dt><dd>{rolleVorgabeText(s.rolle).replace(/^HF /, 'Puls ')}</dd></>}
                {s.km != null && <><dt>Strecke</dt><dd>{zahl(s.km)} km</dd></>}
                <dt>Dauer</dt><dd>{s.dauer}</dd>
              </dl>
              {s.verpflegung?.text && (
                <div className="mc-verpflegung"><strong>Verpflegung</strong><div>{s.verpflegung.text}</div></div>
              )}
              {verschieben}
              {s.hinweis && <><h3>Warum diese Einheit</h3><p className="mc-m">{klartext(s.hinweis)}</p></>}
            </>
          )}
        </>
      )}
    </div>
  )
}
