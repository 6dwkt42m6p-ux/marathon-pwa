// Inhalt: Bereich Einheiten — alle Aktivitäten nach Wochen mit Filter; Detail daneben (breit) oder als eigene Adresse (schmal).
// Regeln: nur Anzeige; Zuordnung zum Plan über lib/planAnsicht, Inhalt des Details in Einheit.

import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Ablauf from '../bausteine/Ablauf'
import Detailfeld from '../bausteine/Detailfeld'
import Icon from '../bausteine/Icon'
import Karte from '../bausteine/Karte'
import Kennzahl from '../bausteine/Kennzahl'
import Knopf from '../bausteine/Knopf'
import Segment from '../bausteine/Segment'
import Einheit from './Einheit'
import { datum, vonBis, STATUS_TEXT } from '../bausteine/format'
import { zeilenTexte } from '../plan/texte'
import { usePlanDaten } from '../shell/usePlanDaten'
import { useMedia, AB_BREIT } from '../shell/useMedia'
import type { BereichProps } from '../shell/types'
import { ablaufSegmente, zahl } from '../../lib/einheitText'
import { phaseText, wochenTage, type Eintrag, type Woche } from '../../lib/planAnsicht'
import { localISODate, mondayOf, type ActivitySummary } from '../../lib/strava'
import { loadNote } from '../../lib/storage'
import { resolveNote } from '../../lib/notesSync'
import { useRunLabels } from '../../lib/runLabels'
import { activeLabel, labelText } from '../../lib/strava/labels'
import './einheiten.css'

const FILTER = [{ wert: 'alle', text: 'Alle' }, { wert: 'run', text: 'Lauf' }, { wert: 'ride', text: 'Rad' }, { wert: 'hike', text: 'Berg' }] as const
type Filter = typeof FILTER[number]['wert']
const WOCHEN_JE_SEITE = 8

const montagVon = (a: ActivitySummary) => localISODate(mondayOf(a.date))
/** Ohne geplante Einheit trägt die Aktivität ihren eigenen Namen. */
const texte = (e: Eintrag, w: Woche) => {
  const t = zeilenTexte(e, !!w.plan)
  return e.session ? t : { ...t, titel: e.akt?.name || t.titel }
}

export default function Einheiten(props: BereichProps) {
  const { settings, activitiesVersion, route, gehe, schliesse } = props
  const daten = usePlanDaten(settings, activitiesVersion)
  const { plan, wochen, acts, loading } = daten
  const labels = useRunLabels()
  const breit = useMedia(AB_BREIT)
  const [filter, setFilter] = useState<Filter>('alle')
  const [seiten, setSeiten] = useState(1)
  const [platz, setPlatz] = useState<HTMLDivElement | null>(null)
  const [, setStand] = useState(0)

  const gefiltert = useMemo(() => {
    const montage = new Set(acts.filter(a => filter === 'alle' || a.actType === filter).map(montagVon))
    return wochen.filter(w => montage.has(w.montag)).reverse()
  }, [acts, wochen, filter])

  if (loading) return <div className="mc-m" role="status">Einheiten werden geladen…</div>
  if (!acts.length) {
    return (
      <Karte titel="Noch keine Einheiten">
        <p>Verbinde Strava im Profil. Danach erscheinen hier alle Läufe, Radfahrten und Wanderungen.</p>
        <Knopf onClick={() => gehe({ bereich: 'profil' })}>Zum Profil</Knopf>
      </Karte>
    )
  }

  const eintraege = (w: Woche) => wochenTage(w, acts, new Date(), daten.rennen).flatMap(t => t.eintraege).filter(e => e.akt)
  const offenId = route.detail ? Number(route.detail) : null
  const offenAkt = acts.find(a => a.id === offenId)
  const offenWoche = offenAkt && wochen.find(w => w.montag === montagVon(offenAkt))
  const offen = offenWoche && eintraege(offenWoche).find(e => e.akt!.id === offenId)
  const hatNotiz = (id: number) => resolveNote(loadNote(id), plan?.notes?.[String(id)] ?? null) !== null
  const wanderungen = acts.filter(a => a.actType === 'hike')

  const zeile = (e: Eintrag, w: Woche) => {
    const a = e.akt!
    const t = texte(e, w)
    const korrektur = a.actType === 'run' ? activeLabel(labels, a.id) : null
    return (
      <div key={a.id} className="mc-tag">
        <button type="button" className="mc-eintrag" aria-expanded={offenId === a.id}
          onClick={() => gehe({ bereich: 'einheiten', detail: String(a.id) }, offenId !== null)}>
          <span className="mc-eintrag-tag">{e.tag}<b className="mc-n">{e.datum.getDate()}</b></span>
          <span className="mc-eintrag-text">
            <span className="mc-eintrag-titel">{t.titel}</span>
            <span className="mc-m mc-kurz">{t.unter}{hatNotiz(a.id) && ' · Notiz'}</span>
            {korrektur && <span className="mc-marker">Korrigiert: {labelText(korrektur)}</span>}
          </span>
          <Ablauf segmente={e.session ? ablaufSegmente(e.session) : [{ g: 1, zone: 1 }]} klein />
          <span className="mc-eintrag-mass">
            <span className="mc-n">{e.session && <Icon name="haken" size={14} />}{t.gross}</span>
            {t.klein && <span className="mc-m">{t.klein}</span>}
          </span>
        </button>
      </div>
    )
  }

  const wandern = wanderungen.length > 0 && (filter === 'alle' || filter === 'hike') && (
    <Karte titel="Wandern in den letzten 52 Wochen">
      <div className="mc-drei">
        <Kennzahl wert={String(wanderungen.length)} name={wanderungen.length === 1 ? 'Wanderung' : 'Wanderungen'} />
        <Kennzahl wert={Math.round(wanderungen.reduce((s, a) => s + a.distanceKm, 0)).toLocaleString('de-DE')} name="Kilometer" />
        <Kennzahl wert={Math.round(wanderungen.reduce((s, a) => s + a.elevationM, 0)).toLocaleString('de-DE')} name="Höhenmeter" />
      </div>
      <p className="mc-m">Wandern zählt als aerobe Zusatzbelastung. Höhenmeter stärken Herz und Kreislauf.</p>
    </Karte>
  )

  const zu = () => schliesse('einheiten')
  const feld = route.detail && (offen && offenWoche ? (
    <Detailfeld key={offenId} titel={texte(offen, offenWoche).titel} onZu={zu}
      unter={`${datum(offen.datum, { weekday: 'long', day: 'numeric', month: 'short' })} · ${STATUS_TEXT[offen.status]}`}>
      <div className="mc-m">{offenWoche.plan ? `Woche ${offenWoche.plan.week_nr} · ${phaseText(offenWoche.plan.phase)}` : 'Ohne gespeicherten Plan'}</div>
      <Einheit {...props} eintrag={offen} daten={daten} onGespeichert={() => setStand(n => n + 1)} />
    </Detailfeld>
  ) : (
    <Detailfeld key="unbekannt" titel="Einheit nicht gefunden" onZu={zu}>
      <p>Diese Einheit ist auf diesem Gerät nicht gespeichert.</p>
    </Detailfeld>
  ))

  return (
    <>
      <div className="mc-umschalter mc-umschalter-vier">
        <Segment label="Sportart" optionen={FILTER} wert={filter} onWahl={f => { setFilter(f); setSeiten(1) }} />
      </div>
      {!plan && <div className="mc-hinweis" role="status">Noch kein Trainingsplan vom Desktop, deshalb ohne Vergleich mit dem Plan.</div>}
      <div className="mc-neben">
        <div className="mc-einheitenliste">
          {filter === 'hike' && wandern}
          {!gefiltert.length && <p className="mc-m">Keine Aktivitäten dieser Art.</p>}
          {gefiltert.slice(0, seiten * WOCHEN_JE_SEITE).map(w => (
            <section key={w.montag}>
              <div className="mc-zwischen">
                <h2>{w.zeit === 'laufend' ? 'Diese Woche' : vonBis(w.montag)}</h2>
                {!!w.gelaufen && <span className="mc-m">{zahl(w.gelaufen)} km Laufen</span>}
              </div>
              <div className="mc-tage">
                {eintraege(w).filter(e => filter === 'alle' || e.akt!.actType === filter).reverse().map(e => zeile(e, w))}
              </div>
            </section>
          ))}
          {gefiltert.length > seiten * WOCHEN_JE_SEITE && <Knopf zweit onClick={() => setSeiten(n => n + 1)}>Ältere Wochen zeigen</Knopf>}
          {filter === 'alle' && wandern}
        </div>
        <div className="mc-platz" ref={setPlatz} />
      </div>
      {feld && (breit ? platz && createPortal(feld, platz) : feld)}
    </>
  )
}
