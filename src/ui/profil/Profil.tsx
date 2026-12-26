// Inhalt: Bereich Profil; Darstellung, Rückschalter, alte Einstellungen (bis T-351).

import { lazy } from 'react'
import Karte from '../bausteine/Karte'
import Knopf from '../bausteine/Knopf'
import Segment from '../bausteine/Segment'
import type { BereichProps } from '../shell/types'

const Settings = lazy(() => import('../../components/Settings'))

export default function Profil({ settings, onUpdate, darstellung, waehleDarstellung, onAlteAnsicht }: BereichProps) {
  return (
    <>
      <Karte titel="Darstellung">
        <Segment label="Darstellung" wert={darstellung} onWahl={waehleDarstellung}
          optionen={[{ wert: 'dunkel', text: 'Dunkel' }, { wert: 'hell', text: 'Hell' }, { wert: 'auto', text: 'Automatisch' }]} />
        <p className="mc-m">Gilt nur für dieses Gerät.</p>
      </Karte>
      <Karte titel="Neue Ansicht">
        <p className="mc-m">Beide Ansichten nutzen dieselben Daten.</p>
        <Knopf zweit onClick={onAlteAnsicht}>Zur alten Ansicht</Knopf>
      </Karte>
      <div className="mc-alt">
        <Settings settings={settings} onUpdate={onUpdate} />
      </div>
    </>
  )
}
