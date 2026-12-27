// Inhalt: Bereich Profil (T-351): Rennen, Training, Leistung, Verbindungen, Darstellung, Export, Begriffe.
// Regeln: Einstellungen gehören dem Mac; hier Stand und Änderungswünsche über lib/appSettings.

import Karte from '../bausteine/Karte'
import Knopf from '../bausteine/Knopf'
import Mehr from '../bausteine/Mehr'
import Segment from '../bausteine/Segment'
import { useGeraeteSync } from '../../components/useGeraeteSync'
import { useAppSettings, type Grenzen, type Werte } from '../../lib/appSettings'
import { hasToken } from '../../lib/githubSync'
import { GLOSSARY, label } from '../../lib/glossary'
import type { BereichProps } from '../shell/types'
import Einstellung from './Einstellung'
import Export from './Export'
import Formular from './Formular'
import Leistung from './Leistung'
import Reisen from './Reisen'
import { GRUPPEN, schluessel } from './felder'
import { KURZ } from './texte'
import { Abgleich, Pause, Strava } from './Verbindungen'
import './profil.css'

function Gruppen({ ids, werte, grenzen }: { ids: string[]; werte: Werte; grenzen: Grenzen }) {
  return GRUPPEN.filter(g => ids.includes(g.id)).map(g => (
    <Einstellung key={g.id} titel={g.titel} kurz={KURZ[g.id](werte)} keys={schluessel(g.felder)}>
      {(speichere, zu) => <Formular felder={g.felder} werte={werte} grenzen={grenzen} onZu={zu} onSpeichern={p => speichere(p.changes)} />}
    </Einstellung>
  ))
}

export default function Profil({ darstellung, waehleDarstellung, onAlteAnsicht }: BereichProps) {
  const { values, limits } = useAppSettings()
  const sync = useGeraeteSync()
  return (
    <>
      {values ? (
        <>
          <Karte titel="Rennen"><Gruppen ids={['hauptrennen', 'vorbereitung']} werte={values} grenzen={limits} /></Karte>
          <Karte titel="Training">
            <Gruppen ids={['training']} werte={values} grenzen={limits} />
            <Reisen werte={values} />
            <Pause s={sync} />
            <Gruppen ids={['verpflegung']} werte={values} grenzen={limits} />
          </Karte>
          <Karte titel="Körper und Leistung">
            <Gruppen ids={['athlet', 'referenz']} werte={values} grenzen={limits} />
            <Leistung werte={values} grenzen={limits} />
            <Gruppen ids={['ftp']} werte={values} grenzen={limits} />
          </Karte>
        </>
      ) : (
        <>
          <div className="mc-hinweis" role="status">
            {hasToken() ? 'Dein Mac hat noch keine Einstellungen gesendet. Sie erscheinen nach seinem nächsten Abgleich.'
              : 'Dein Mac hat noch keine Einstellungen gesendet. Richte zuerst den Geräte-Abgleich ein.'}
          </div>
          <Karte titel="Training"><Pause s={sync} /></Karte>
        </>
      )}
      <Strava />
      <Abgleich s={sync} />
      <Karte titel="Darstellung">
        <Segment label="Darstellung" wert={darstellung} onWahl={waehleDarstellung}
          optionen={[{ wert: 'dunkel', text: 'Dunkel' }, { wert: 'hell', text: 'Hell' }, { wert: 'auto', text: 'Automatisch' }]} />
        <p className="mc-m">Gilt nur für dieses Gerät.</p>
      </Karte>
      <Export />
      <Karte titel="Begriffe">
        <Mehr text={`Alle ${Object.keys(GLOSSARY).length} Abkürzungen anzeigen`}>
          <dl className="mc-begriffe">
            {Object.entries(GLOSSARY).map(([k, g]) => <div key={k}><dt>{label(k)}</dt><dd>{g.short}</dd></div>)}
          </dl>
        </Mehr>
      </Karte>
      <Karte titel="Neue Ansicht">
        <p className="mc-m">Beide Ansichten nutzen dieselben Daten.</p>
        <Knopf zweit onClick={onAlteAnsicht}>Zur alten Ansicht</Knopf>
      </Karte>
    </>
  )
}
