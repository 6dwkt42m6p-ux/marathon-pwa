// Inhalt: Inhalt einer Einheit — „Überblick“ (Vergleich, Ablauf, Notiz) und, wenn gelaufen, „Auswertung“.
// Genutzt von den Bereichen Plan und Einheiten.

import { lazy, Suspense, useState, type ReactNode } from 'react'
import Ablauf from '../bausteine/Ablauf'
import Segment from '../bausteine/Segment'
import { dauer } from '../bausteine/format'
import Notiz from './Notiz'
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

// Eigenes Bundle: die Auswertung (Verlauf, Runden, Plan-Abgleich) braucht nicht jeder Start.
const Auswertung = lazy(() => import('./Auswertung'))

const GEMACHT = { run: 'Gelaufen', ride: 'Gefahren', hike: 'Gewandert' }

function Vergleich({ eintrag }: { eintrag: Eintrag }) {
  const { session: s, akt: a } = eintrag
  if (!a) return null
  const zeilen = [
    ['Strecke', s?.km != null ? `${zahl(s.km)} km` : '–', `${zahl(a.distanceKm)} km`],
    ['Dauer', s?.dauer || '–', dauer(a.durationSec)],
    ...(a.actType === 'run' && a.paceSec > 0 ? [['Ø Tempo', '–', `${a.paceFmt} /km`]] : []),
    ...(a.avgHr ? [['Ø Puls', '–', `${Math.round(a.avgHr)}`]] : []),
    ...(a.maxHr ? [['Höchster Puls', '–', `${Math.round(a.maxHr)}`]] : []),
    ['Höhenmeter', '–', `${a.elevationM} m`],
  ]
  return (
    <table className="mc-vergleich">
      <thead><tr><th scope="col">Vergleich</th><th scope="col">Geplant</th><th scope="col">{GEMACHT[a.actType]}</th></tr></thead>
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
        <Suspense fallback={<div className="mc-m" role="status">Lädt…</div>}>
          <Auswertung key={akt.id} act={akt} syncedPlan={daten.plan} testRuns={daten.data?.testRuns}
            // Der Kommentar nennt die heutige Frische und passt deshalb nur zu den jüngsten Einheiten.
            mitAbweichung={daten.acts.slice(0, 7).some(a => a.id === akt.id)}
            tsb={computeAtlCtl(daten.cached, syncedFtp ?? undefined, syncedThreshold ?? undefined).tsb}
            effectiveVdot={effectiveVdot} settings={settings} syncedThreshold={syncedThreshold} />
        </Suspense>
      ) : (
        <>
          {s && <Ablauf segmente={ablaufSegmente(s)} />}
          <Vergleich eintrag={eintrag} />
          {s && (
            <>
              {schritte(s).length > 0 && (
                <><h3>Ablauf</h3><ol className="mc-schritte">{schritte(s).map((t, i) => <li key={i}>{t}</li>)}</ol></>
              )}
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
            </>
          )}
          {akt && <Notiz key={akt.id} akt={akt} plan={daten.plan} onGespeichert={onGespeichert} />}
          {s?.hinweis && <><h3>Warum diese Einheit</h3><p className="mc-m">{klartext(s.hinweis)}</p></>}
        </>
      )}
    </div>
  )
}
