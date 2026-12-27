// Inhalt: Bereich Plan — Saisonverlauf, eine Woche mit geplant/gelaufen, Übersicht nach Phasen, Einheit.
// Regeln: nur Anzeige; Adresse `#/plan/<Woche>[.<Tag>-<Nr>]` bzw. `#/plan/uebersicht`.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Segment from '../bausteine/Segment'
import Icon from '../bausteine/Icon'
import Detailfeld from '../bausteine/Detailfeld'
import Verschieben from '../bausteine/Verschieben'
import TauschStatus from '../bausteine/TauschStatus'
import TestHinweise from '../bausteine/TestHinweise'
import { datum, vonBis, STATUS_TEXT } from '../bausteine/format'
import { usePlanDaten } from '../shell/usePlanDaten'
import { useTausch } from '../shell/useTausch'
import { useMedia, AB_BREIT } from '../shell/useMedia'
import { isoWoche } from '../shell/route'
import type { BereichProps } from '../shell/types'
import { wochenTage, verschiebeRegel, phaseText } from '../../lib/planAnsicht'
import { istOptional, optionalText, wochenPhase, weekHasSessionError } from '../../lib/plan'
import { zahl } from '../../lib/einheitText'
import Saison from './Saison'
import Wochenansicht from './Wochenansicht'
import { zeilenTexte } from './texte'
import Rollenwoche from './Rollenwoche'
import Uebersicht from './Uebersicht'
import Einheit from '../einheiten/Einheit'

export default function Plan(props: BereichProps) {
  const { settings, activitiesVersion, route, gehe, schliesse } = props
  const daten = usePlanDaten(settings, activitiesVersion)
  const { plan, wochen, acts, loading, veraltet } = daten
  const breit = useMedia(AB_BREIT)
  const [platz, setPlatz] = useState<HTMLDivElement | null>(null)
  const [, setStand] = useState(0)
  const feldRef = useRef<HTMLDivElement | null>(null)

  const uebersicht = route.detail === 'uebersicht'
  const [adrWoche, key] = uebersicht ? [] : (route.detail?.split('.') ?? [])
  const laufend = wochen.findIndex(w => w.zeit === 'laufend')
  const gesucht = wochen.findIndex(w => isoWoche(w.montag) === adrWoche)
  const index = gesucht >= 0 ? gesucht : Math.max(0, laufend)
  const woche = wochen[index]
  const tage = woche ? wochenTage(woche, acts, new Date(), daten.rennen) : []
  const eintrag = tage.flatMap(t => t.eintraege).find(e => e.key === key)
  const tausch = useTausch(daten, woche?.plan ?? null)

  // Feld unter den Spalten (wenig Platz): in Sicht holen.
  useEffect(() => { if (eintrag && breit) feldRef.current?.scrollIntoView?.({ block: 'nearest' }) }, [eintrag?.key, breit, platz])  // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="mc-m" role="status">Plan wird geladen…</div>
  if (!plan && !acts.length) {
    return (
      <section className="mc-karte">
        <h2>Noch kein Trainingsplan</h2>
        <p>Öffne die Trainingscoach-App am Desktop, erstelle deinen Plan und synchronisiere ihn. Er erscheint danach hier.</p>
      </section>
    )
  }

  const zeige = (montag: string) => gehe({ bereich: 'plan', detail: isoWoche(montag) }, !uebersicht)
  const oeffne = (k: string) => gehe({ bereich: 'plan', detail: `${isoWoche(woche.montag)}.${k}` }, !!eintrag)
  const zu = () => schliesse('plan')
  const regel = eintrag ? verschiebeRegel(woche, tage, eintrag) : null
  const prozent = woche.geplant ? Math.min(100, (woche.gelaufen ?? 0) / woche.geplant * 100) : 0
  const phase = woche.plan ? phaseText(wochenPhase(woche.plan)) : ''

  return (
    <>
      <div className="mc-umschalter">
        <Segment label="Ansicht" wert={uebersicht ? 'uebersicht' : 'woche'}
          optionen={[{ wert: 'woche', text: 'Woche' }, { wert: 'uebersicht', text: 'Übersicht' }]}
          onWahl={w => gehe({ bereich: 'plan', detail: w === 'uebersicht' ? 'uebersicht' : undefined }, true)} />
      </div>
      {!plan && <div className="mc-hinweis" role="status">Noch kein Trainingsplan vom Desktop. Angezeigt wird nur, was du gelaufen bist.</div>}
      {veraltet && <div className="mc-hinweis" role="status">Der Plan ist vielleicht veraltet. Bitte am Desktop aktualisieren.</div>}

      {uebersicht ? <Uebersicht wochen={wochen} onWahl={zeige} /> : (
        <>
          <Saison wochen={wochen} index={index} onWahl={i => zeige(wochen[i].montag)} />
          <div className="mc-neben mc-wochenbereich">
            <div className="mc-woche">
              <section className="mc-karte">
                <div className="mc-wochenkopf">
                  <button type="button" className="mc-rund" aria-label="Vorige Woche" disabled={index === 0}
                    onClick={() => zeige(wochen[index - 1].montag)}><Icon name="links" /></button>
                  <div>
                    <h2>{woche.plan ? `Woche ${woche.plan.week_nr} · ${phase}` : 'Ohne Plan'}</h2>
                    <div className="mc-m">{vonBis(woche.montag)} {woche.montag.slice(0, 4)}</div>
                  </div>
                  <button type="button" className="mc-rund" aria-label="Nächste Woche" disabled={index === wochen.length - 1}
                    onClick={() => zeige(wochen[index + 1].montag)}><Icon name="rechts" /></button>
                </div>
                <div className="mc-kmzeile">
                  <div>
                    <span className="mc-n">{zahl(woche.gelaufen ?? woche.geplant ?? 0)}</span>{' '}
                    <span className="mc-m">{
                      woche.gelaufen == null ? (woche.geplant != null ? 'km geplant' : 'km')
                        : woche.geplant ? `von ${zahl(woche.geplant)} km` : 'km gelaufen'
                    }{optionalText(woche.optional)}</span>
                  </div>
                  {woche.zeit !== 'laufend' && laufend >= 0 && (
                    <button type="button" className="mc-link" onClick={() => zeige(wochen[laufend].montag)}>Diese Woche</button>
                  )}
                </div>
                {woche.gelaufen != null && !!woche.geplant && (
                  <div className="mc-fortschritt" aria-hidden="true"><span style={{ width: `${prozent}%` }} /></div>
                )}
                {!woche.plan && plan && <div className="mc-m">Für diese Woche ist kein Plan gespeichert.</div>}
                {woche.plan && weekHasSessionError(woche.plan) && (
                  <div className="mc-hinweis" role="alert">Die Einheiten dieser Woche konnten nicht erzeugt werden. Bitte am Desktop prüfen.</div>
                )}
                {woche.plan && woche.zeit === 'vergangen' && (
                  <div className="mc-m">Vorgaben nach heutigem Rechenstand, sie können vom damals gezeigten Plan abweichen.</div>
                )}
                {woche.plan && <Rollenwoche montag={woche.montag} plan={woche.plan} vergangen={woche.zeit === 'vergangen'} />}
                <TestHinweise wochen={wochen} montag={woche.montag} />
                <TauschStatus tausch={tausch} tage={tage} />
              </section>
              <Wochenansicht tage={tage} mitPlan={!!woche.plan} vergangen={woche.zeit === 'vergangen'} breit={breit}
                offen={eintrag?.key} onOeffne={oeffne} />
              {plan && (
                <div className="mc-m">Plan erstellt am {new Date(plan.generatedAt).toLocaleDateString('de-DE')} · Formwert (VDOT) {zahl(plan.vdot)}</div>
              )}
            </div>
            <div className="mc-platz" ref={setPlatz} />
          </div>
        </>
      )}

      {eintrag && !uebersicht && (() => {
        const feld = (
          <Detailfeld key={`${woche.montag}.${eintrag.key}`} titel={zeilenTexte(eintrag, !!woche.plan).titel}
            unter={`${datum(eintrag.datum, { weekday: 'long', day: 'numeric', month: 'short' })} · ${STATUS_TEXT[eintrag.status]}${eintrag.session && istOptional(eintrag.session) && eintrag.status !== 'optional' ? ' · Optional' : ''}`}
            onZu={zu}>
            <div ref={feldRef}>
              <div className="mc-m">{woche.plan ? `Woche ${woche.plan.week_nr} · ${phase}` : 'Ohne gespeicherten Plan'}</div>
              <Einheit {...props} eintrag={eintrag} daten={daten} onGespeichert={() => setStand(n => n + 1)}
                verschieben={regel && (
                  <>
                    <Verschieben tage={tage} tag={eintrag.tag} regel={regel} onWahl={ziel => {
                      tausch.verschiebe(eintrag.session!.original_tag!, ziel)
                      gehe({ bereich: 'plan', detail: `${isoWoche(woche.montag)}.${ziel}-0` }, true)
                    }} />
                    <TauschStatus tausch={tausch} tage={tage} />
                  </>
                )} />
            </div>
          </Detailfeld>
        )
        return breit ? platz && createPortal(feld, platz) : feld
      })()}
    </>
  )
}
