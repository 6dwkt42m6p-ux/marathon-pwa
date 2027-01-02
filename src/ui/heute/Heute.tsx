// Inhalt: Bereich Heute — Einheit des Tages, laufende Woche, Kurzstand Form, nächste Prüfpunkte.
// Regeln: nur Anzeige; kein Vorschlag nach ausgefallenen Einheiten (Spec), sie werden nur benannt.

import Ablauf from '../bausteine/Ablauf'
import Karte from '../bausteine/Karte'
import Knopf from '../bausteine/Knopf'
import Icon from '../bausteine/Icon'
import TauschStatus from '../bausteine/TauschStatus'
import TestHinweise from '../bausteine/TestHinweise'
import Pruefpunkte from '../bausteine/Pruefpunkte'
import { pruefpunkte } from '../shell/pruefpunkte'
import { datum, istWert, SPORT } from '../bausteine/format'
import { usePlanDaten } from '../shell/usePlanDaten'
import { useTausch } from '../shell/useTausch'
import { isoWoche } from '../shell/route'
import { naechstesRennen, inTagen } from '../shell/kopf'
import type { BereichProps } from '../shell/types'
import { usePlanNeuberechnung } from '../../hooks/useWochenTausch'
import { wochenTage, verschiebeRegel, tsbStufe, WOCHENTAGE, type PlanTag } from '../../lib/planAnsicht'
import { ablaufSegmente, einheitMass, einheitTitel, zahl } from '../../lib/einheitText'
import { istOptional, letzterPlanCheck, optionalText, syncedSessionForTag, weekHasSessionError } from '../../lib/plan'
import { computeAtlCtl, thisWeekKm, localISODate, DAY_TAGS } from '../../lib/strava'
import { hasToken } from '../../lib/githubSync'
import { activeInjuryBreak, effectiveWindow, loadPendingMutation, isPendingMutationApplied } from '../../lib/injury'
import Heutekarte from './Heutekarte'

const FORM = { ueberlastet: 'Stark ermüdet', aufbau: 'Im Aufbau, etwas ermüdet', fit: 'Frisch', rennform: 'Sehr frisch' }
const langerTag = (d: Date) => datum(d, { weekday: 'long' })

export default function Heute({ settings, activitiesVersion, syncedFtp, syncedThreshold, gehe }: BereichProps) {
  const daten = usePlanDaten(settings, activitiesVersion)
  const { plan, data, wochen, acts, cached, loading, veraltet, rennen: termine } = daten
  usePlanNeuberechnung(settings)
  const woche = wochen.find(w => w.zeit === 'laufend')
  const tage = woche ? wochenTage(woche, acts, new Date(), termine) : []
  const tausch = useTausch(daten, woche?.plan ?? null)

  if (loading) return <div className="mc-m" role="status">Plan wird geladen…</div>

  const jetzt = new Date()
  const heuteIso = localISODate(jetzt)
  const heute = tage.find(t => t.heute)
  const sessions = heute?.eintraege.filter(e => e.session) ?? []
  const zusatz = heute?.eintraege.filter(e => !e.session) ?? []
  const rennen = naechstesRennen(settings, jetzt)
  const gelaufen = Math.round(thisWeekKm(cached) * 10) / 10

  const offen = loadPendingMutation()
  const pausen = plan?.injury_breaks ?? []
  const pause = activeInjuryBreak(pausen, jetzt) ?? (
    offen?.type === 'start' && !isPendingMutationApplied(offen, pausen)
      ? activeInjuryBreak([{ ...offen, id: 'ausstehend', end: null, created_at: offen.ts }], jetzt) : null
  )
  const urlaub = !!woche?.plan && /Urlaub/.test(woche.plan.phase)
  const reise = urlaub && woche!.plan!.sessions.some(istOptional)
  const fehler = !!woche?.plan && weekHasSessionError(woche.plan)

  const oeffne = (montag: string, key?: string) =>
    gehe({ bereich: 'plan', detail: key ? `${isoWoche(montag)}.${key}` : isoWoche(montag) })

  // Nächste Einheit nach heute (diese oder nächste Woche).
  const folgende: PlanTag[] = wochen.filter(w => w.zeit !== 'vergangen').slice(0, 2).flatMap(w => wochenTage(w, acts, jetzt, termine))
  const naechste = folgende.find(t => localISODate(t.datum) > heuteIso && t.eintraege.some(e => e.session))
  const naechsteEinheit = naechste?.eintraege.find(e => e.session)?.session

  const check = letzterPlanCheck(woche?.plan ?? null, acts[0] ?? null, cached.length ? computeAtlCtl(cached, syncedFtp ?? undefined, syncedThreshold ?? undefined).tsb : 0)
  const geplantSession = woche?.plan && acts[0] ? syncedSessionForTag(woche.plan, DAY_TAGS[acts[0].date.getDay()], acts[0].actType) : null
  const geplantName = geplantSession ? einheitTitel(geplantSession) : check?.plannedLabel
  const form = cached.length ? computeAtlCtl(cached, syncedFtp ?? undefined, syncedThreshold ?? undefined) : null
  const ausgefallen = tage.flatMap(t => t.eintraege).filter(e => e.status === 'ausgefallen')

  const punkte = pruefpunkte(wochen, acts, termine, settings, data?.settings ?? null)

  return (
    <div className="mc-zwei">
      <div>
        {veraltet && <div className="mc-hinweis" role="status">Der Plan ist vielleicht veraltet. Dein Mac aktualisiert ihn, sobald er an ist.</div>}
        {fehler && <div className="mc-hinweis" role="alert">Die Einheiten dieser Woche konnten nicht erzeugt werden. Bitte am Mac prüfen.</div>}

        {rennen && rennen.tage <= 6 && (
          <div className="mc-hinweis" role="status">
            <strong>{rennen.tage === 0 ? `Heute ist Renntag: ${rennen.name}` : `Rennwoche: ${rennen.name} ${inTagen(rennen.tage)}`}</strong>
          </div>
        )}
        {!rennen && (
          <Karte titel="Alle Rennen sind vorbei">
            <p>Trag im Profil den nächsten Termin ein, dann rechnet dein Mac einen neuen Plan.</p>
            <Knopf onClick={() => gehe({ bereich: 'profil' })}>Zum Profil</Knopf>
          </Karte>
        )}
        {pause && (
          <Karte titel="Verletzungspause">
            <p>Voraussichtlich bis {datum(effectiveWindow(pause).end, { day: 'numeric', month: 'long' })}.
              {pause.id === 'ausstehend' && ' Die Übertragung an den Mac steht noch aus.'}</p>
            <Knopf zweit onClick={() => gehe({ bereich: 'profil' })}>Pause im Profil ändern</Knopf>
          </Karte>
        )}

        {!plan ? (
          <Karte titel="Noch kein Trainingsplan">
            <p>{hasToken() ? 'Dein Mac hat noch keinen Plan gesendet. Er erscheint nach seinem nächsten Abgleich.'
              : 'Der Plan wird auf deinem Mac berechnet. Richte im Profil den Geräte-Abgleich ein, dann erscheint er hier.'}</p>
            <Knopf onClick={() => gehe({ bereich: 'profil' })}>Zum Profil</Knopf>
          </Karte>
        ) : !woche?.plan ? (
          <Karte titel="Kein Plan für diese Woche">
            <p>Für die laufende Woche ist kein Plan gespeichert.</p>
          </Karte>
        ) : sessions.length ? (
          sessions.map(e => (
            <Heutekarte key={e.key} eintrag={e} tage={tage} onAnsehen={() => oeffne(woche.montag, e.key)}
              regel={tausch.regel(verschiebeRegel(woche, tage, e))}
              onVerschieben={ziel => tausch.verschiebe(e.session!.original_tag!, ziel)} />
          ))
        ) : !fehler && (
          <Karte titel={reise ? 'Reise' : urlaub ? 'Urlaub' : pause ? 'Heute kein Training' : 'Ruhetag'}>
            <p>{reise ? 'Heute ist nichts geplant. Laufen ist auf dieser Reise optional.' : urlaub ? 'Heute ist nichts geplant.' : 'Heute steht keine Einheit im Plan.'}</p>
            {naechste && naechsteEinheit && (
              <p className="mc-m">Als Nächstes {langerTag(naechste.datum)}: {einheitTitel(naechsteEinheit)}, {einheitMass(naechsteEinheit)}{istOptional(naechsteEinheit) && ', optional'}</p>
            )}
          </Karte>
        )}
        {zusatz.map(e => (
          <button key={e.key} type="button" className="mc-karte mc-knopfkarte" onClick={() => oeffne(woche!.montag, e.key)}>
            <span><h2>{SPORT[e.akt!.actType]} heute: {istWert(e.akt!)}</h2><span className="mc-m">Nicht im Plan</span></span>
            <Icon name="rechts" />
          </button>
        ))}
        {plan && woche && <TestHinweise wochen={wochen} montag={woche.montag} />}
        {plan && <TauschStatus tausch={tausch} tage={tage} />}

        {check && check.badge !== 'frei' && acts[0] && localISODate(acts[0].date) !== heuteIso && (
          <Karte titel="Letzte Einheit">
            <p>{langerTag(acts[0].date)}: {check.actualType}, {zahl(check.actualKm)} km. Geplant war {geplantName}
              {check.kmDelta !== 0 && ` (${check.kmDelta > 0 ? '+' : ''}${zahl(check.kmDelta)} km)`}.</p>
            <p className="mc-m">{check.coachComment.replace('✓', '').replace('TSB aktuell', 'Deine Form ist').trim()}</p>
          </Karte>
        )}
      </div>

      <div>
        {woche && (
          <section className="mc-karte">
            <button type="button" className="mc-zeilenkopf" onClick={() => oeffne(woche.montag)}>
              <h2>Diese Woche</h2>
              <span><span className="mc-n">{zahl(gelaufen)}</span> <span className="mc-m">{woche.geplant ? `von ${zahl(woche.geplant)} km` : 'km'}{optionalText(woche.optional)}</span></span>
            </button>
            <div className="mc-minitage">
              {tage.map((t, i) => {
                const einheiten = t.eintraege.flatMap(e => e.session ?? [])
                const s = einheiten[0]
                const km = einheiten.reduce((n, x) => n + (x.km ?? 0), 0)
                const erledigt = t.eintraege.some(e => e.akt)
                const weg = t.eintraege.some(e => e.status === 'ausgefallen')
                return (
                  <div key={t.tag} className={t.heute ? 'heute' : undefined}>
                    <div className={weg ? 'mc-mini weg' : 'mc-mini'}>{s && <Ablauf segmente={ablaufSegmente(s)} klein />}</div>
                    <span>{WOCHENTAGE[i]}</span>
                    <small>{erledigt ? 'fertig' : weg ? 'fehlt' : km ? zahl(km) : ''}</small>
                  </div>
                )
              })}
            </div>
            {reise && <p className="mc-m">Reisewoche: Laufen ist unterwegs optional.</p>}
            {ausgefallen.length > 0 && (
              <p className="mc-m">Ausgefallen: {ausgefallen.map(e => `${langerTag(e.datum)} ${einheitTitel(e.session!)}`).join(', ')}.</p>
            )}
          </section>
        )}
        {form && (
          <button type="button" className="mc-karte mc-knopfkarte" onClick={() => gehe({ bereich: 'form' })}>
            <span>
              <h2>{FORM[tsbStufe(form.tsb)]}</h2>
              <span className="mc-m">Belastung der letzten 6 Wochen {zahl(form.ctl)}, der letzten 7 Tage {zahl(form.atl)}</span>
            </span>
            <Icon name="rechts" />
          </button>
        )}
        <Pruefpunkte punkte={punkte} onWoche={oeffne} />
      </div>
    </div>
  )
}
