// Inhalt: Karte zur Einheit des Tages (offen oder erledigt).

import { useState } from 'react'
import Ablauf from '../bausteine/Ablauf'
import Knopf from '../bausteine/Knopf'
import Verschieben from '../bausteine/Verschieben'
import { istWert, istZusatz, SPORT } from '../bausteine/format'
import { ablaufSegmente, einheitMass, einheitTitel, klartext, schritte } from '../../lib/einheitText'
import { istOptional } from '../../lib/plan'
import type { Eintrag, PlanTag, Verschieberegel } from '../../lib/planAnsicht'

interface Props {
  eintrag: Eintrag
  tage: PlanTag[]
  onAnsehen: () => void
  /** null: nichts zu verschieben */
  regel: Verschieberegel | null
  onVerschieben: (ziel: string) => void
}

export default function Heutekarte({ eintrag, tage, onAnsehen, regel, onVerschieben }: Props) {
  const [wahl, setWahl] = useState(false)
  const s = eintrag.session!
  const a = eintrag.akt
  return (
    <section className="mc-karte mc-heutekarte">
      <div className="mc-heutekopf">
        <div>
          {a && <div className="mc-erledigt">Erledigt</div>}
          <h2>{einheitTitel(s)}</h2>
          {istOptional(s) && <span className="mc-marker">optional</span>}
          <div className="mc-m">{a ? istZusatz(a) : klartext(s.vorgabe)}</div>
        </div>
        <div>
          <div className="mc-n">{a ? istWert(a) : einheitMass(s)}</div>
          <div className="mc-m">{a ? `Plan ${einheitMass(s)}` : s.km !== null ? s.dauer : ''}</div>
        </div>
      </div>
      {!a && (
        <>
          <Ablauf segmente={ablaufSegmente(s)} />
          <ol className="mc-schritte">{schritte(s).map((t, i) => <li key={i}>{t}</li>)}</ol>
          {s.verpflegung?.text && <div className="mc-verpflegung"><strong>Verpflegung</strong><div>{s.verpflegung.text}</div></div>}
        </>
      )}
      {a && <p className="mc-m">{SPORT[a.actType]} „{a.name}“ ist erfasst.</p>}
      <div className="mc-knoepfe">
        <Knopf onClick={onAnsehen}>Ansehen</Knopf>
        {!a && regel?.sperre === null && <Knopf zweit aria-expanded={wahl} onClick={() => setWahl(w => !w)}>Verschieben</Knopf>}
      </div>
      {!a && regel?.sperre && <div className="mc-m">{regel.sperre}</div>}
      {wahl && !a && regel?.sperre === null && <Verschieben tage={tage} tag={eintrag.tag} regel={regel} onWahl={z => { setWahl(false); onVerschieben(z) }} />}
    </section>
  )
}
