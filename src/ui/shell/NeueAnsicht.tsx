// Inhalt: Rahmen der Oberfläche (T-346) — Menü links ab 900 px, sonst Leiste unten; Kopf, Banner, Bereich.
// Einstieg: default export NeueAnsicht (von App.tsx geladen). Form liegt in einem eigenen Bundle.
// Regeln: nur Anzeige; Zustand und Sync kommen aus App.tsx.

import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import Icon from '../bausteine/Icon'
import Heute from '../heute/Heute'
import Plan from '../plan/Plan'
import Einheiten from '../einheiten/Einheiten'
import Profil from '../profil/Profil'
import Fehlergrenze from './Fehlergrenze'
import { BEREICHE, unterzeile, naechstesRennen, inTagen } from './kopf'
import Hinweise from './Hinweise'
import { useAuffrischung } from './useAuffrischung'
import { useRoute } from './useRoute'
import { useMedia, AB_BREIT } from './useMedia'
import { useDarstellung } from './useDarstellung'
import type { Bereich, Route } from './route'
import type { AppDaten, BereichProps } from './types'
import './ui.css'
import './bereiche.css'

const Form = lazy(() => import('../form/Form'))

const INHALT: Record<Bereich, ComponentType<BereichProps>> = { heute: Heute, plan: Plan, einheiten: Einheiten, form: Form, profil: Profil }

function startRoute(): Route | undefined {
  const q = new URLSearchParams(window.location.search)
  return q.has('code') || q.has('error') ? { bereich: 'profil' } : undefined
}

export default function NeueAnsicht(daten: AppDaten) {
  const [start] = useState(startRoute)
  const { route, gehe, schliesse } = useRoute(start)
  const { darstellung, theme, waehle } = useDarstellung()
  const breit = useMedia(AB_BREIT)
  const rolle = useRef<HTMLDivElement>(null)
  const { bereich } = route
  const titel = BEREICHE.find(b => b.id === bereich)!.text
  const Inhalt = INHALT[bereich]
  const auffrischung = useAuffrischung()
  const rennen = naechstesRennen(daten.settings)

  // Auch beim Wechsel schmal/breit: die Seite ist dann anders aufgebaut, die alte Position passt nicht mehr (T-365).
  useEffect(() => { if (rolle.current) rolle.current.scrollTop = 0 }, [bereich, breit])

  const flip = () => waehle(theme === 'dark' ? 'hell' : 'dunkel')
  const flipText = theme === 'dark' ? 'Heller Modus' : 'Dunkler Modus'
  const flipIcon = theme === 'dark' ? 'sonne' : 'mond'

  const knopf = (b: (typeof BEREICHE)[number], size: number) => (
    <button key={b.id} type="button" aria-current={b.id === bereich ? 'page' : undefined} onClick={() => gehe({ bereich: b.id })}>
      <Icon name={b.id} size={size} />{b.text}
    </button>
  )

  return (
    <div className="mc">
      <div className="mc-statusleiste" />
      {breit && (
        <nav className="mc-menue" aria-label="Hauptbereiche">
          <div className="mc-marke">
            <div>Marathon Coach</div>
            {rennen && <div className="mc-m">{rennen.name} {inTagen(rennen.tage)}</div>}
          </div>
          {BEREICHE.map(b => knopf(b, 21))}
          <button type="button" className="mc-modus" onClick={flip}><Icon name={flipIcon} />{flipText}</button>
        </nav>
      )}
      <div className="mc-rolle" ref={rolle}>
        <main className={`mc-seite mc-seite-${bereich}`}>
          <header className="mc-kopf">
            <div>
              <div className="mc-m">{auffrischung ?? unterzeile(bereich, daten.settings)}</div>
              <h1>{titel}</h1>
            </div>
            {!breit && (
              <div className="mc-kopf-knoepfe">
                <button type="button" className="mc-rund" onClick={flip} aria-label={flipText}><Icon name={flipIcon} /></button>
                <button type="button" className="mc-rund" onClick={() => gehe({ bereich: 'profil' })}
                  aria-label="Profil und Einstellungen" aria-current={bereich === 'profil' ? 'page' : undefined}>
                  <Icon name="profil" />
                </button>
              </div>
            )}
          </header>

          <Hinweise online={daten.online} onProfil={bereich === 'profil' ? undefined : () => gehe({ bereich: 'profil' })} />
          {daten.speicherWarnung && (
            <div className="mc-hinweis" role="alert">
              <span>Speicher voll, Detaildaten aufgeräumt. Bitte Website-Daten bereinigen, falls das Problem anhält.</span>
              <button type="button" className="mc-rund" onClick={daten.onWarnungZu} aria-label="Warnung schließen"><Icon name="zu" /></button>
            </div>
          )}

          <Fehlergrenze key={bereich}>
            <Suspense fallback={<div className="mc-m" role="status">Lädt…</div>}>
              <Inhalt {...daten} route={route} gehe={gehe} schliesse={schliesse} darstellung={darstellung} waehleDarstellung={waehle} />
            </Suspense>
          </Fehlergrenze>
        </main>
      </div>
      {!breit && (
        <nav className="mc-leiste" aria-label="Hauptbereiche">
          {BEREICHE.filter(b => b.id !== 'profil').map(b => knopf(b, 24))}
        </nav>
      )}
    </div>
  )
}
