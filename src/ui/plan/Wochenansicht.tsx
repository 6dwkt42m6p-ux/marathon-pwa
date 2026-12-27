// Inhalt: Die Tage einer Woche — unter 900 px als Liste, darüber in 7 Spalten.

import Ablauf from '../bausteine/Ablauf'
import Icon from '../bausteine/Icon'
import { ablaufSegmente } from '../../lib/einheitText'
import { istOptional } from '../../lib/plan'
import { zeilenTexte } from './texte'
import type { Eintrag, PlanTag } from '../../lib/planAnsicht'

interface Props {
  tage: PlanTag[]
  mitPlan: boolean
  vergangen: boolean
  breit: boolean
  offen: string | undefined
  onOeffne: (key: string) => void
}

export default function Wochenansicht({ tage, mitPlan, vergangen, breit, offen, onOeffne }: Props) {
  const heuteNr = tage.findIndex(t => t.heute)
  const leer = (t: PlanTag) => !mitPlan ? 'Keine Aktivität' : vergangen || tage.indexOf(t) < heuteNr ? 'Kein Training' : 'Ruhetag'

  const knopf = (e: Eintrag, t: PlanTag) => {
    const x = zeilenTexte(e, mitPlan)
    const verschoben = !!e.session?.original_tag && e.session.original_tag !== e.tag
    const segmente = e.session ? ablaufSegmente(e.session) : [{ g: 1, zone: 1 as const }]
    return (
      <button key={e.key} type="button" className={`mc-eintrag ${e.status}`} aria-expanded={offen === e.key}
        onClick={() => onOeffne(e.key)}>
        {!breit && <span className="mc-eintrag-tag">{t.tag}<b className="mc-n">{t.datum.getDate()}</b></span>}
        <span className="mc-eintrag-text">
          <span className="mc-eintrag-titel">{x.titel}</span>
          {!breit && <span className="mc-m mc-kurz">{x.unter}</span>}
          {e.session && istOptional(e.session) && <span className="mc-marker">optional</span>}
          {verschoben && <span className="mc-marker">verschoben</span>}
        </span>
        <Ablauf segmente={segmente} klein />
        <span className="mc-eintrag-mass">
          <span className="mc-n">{e.akt && <Icon name="haken" size={14} />}{x.gross}</span>
          {x.klein && <span className="mc-m">{x.klein}</span>}
        </span>
      </button>
    )
  }

  if (breit) {
    return (
      <div className="mc-spalten">
        {tage.map(t => (
          <div key={t.tag} className="mc-spalte" data-tag={t.tag}>
            <div className={t.heute ? 'mc-spaltenkopf heute' : 'mc-spaltenkopf'}><span>{t.tag}</span><span>{t.datum.getDate()}.</span></div>
            {t.eintraege.length ? t.eintraege.map(e => knopf(e, t)) : <div className="mc-frei mc-m">{leer(t)}</div>}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="mc-tage">
      {tage.map(t => (
        <div key={t.tag} className={t.heute ? 'mc-tag heute' : 'mc-tag'} data-tag={t.tag}>
          {t.eintraege.length ? t.eintraege.map(e => knopf(e, t)) : (
            <div className="mc-eintrag mc-eintrag-leer">
              <span className="mc-eintrag-tag">{t.tag}<b className="mc-n">{t.datum.getDate()}</b></span>
              <span className="mc-m">{leer(t)}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
