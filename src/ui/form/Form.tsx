// Inhalt: Bereich Form; Segmente Form und Tempo. Bis T-350 die alten Komponenten.

import { lazy } from 'react'
import VdotPaces from '../../components/VdotPaces'
import Karte from '../bausteine/Karte'
import Kennzahl from '../bausteine/Kennzahl'
import Segment from '../bausteine/Segment'
import type { BereichProps } from '../shell/types'

const Analysis = lazy(() => import('../../components/Analysis'))

export default function Form({ settings, effectiveVdot, vdotSynchron, syncedFtp, syncedThreshold, usingDefaultVdot, route, gehe }: BereichProps) {
  const teil = route.detail === 'tempo' ? 'tempo' : 'form'
  return (
    <>
      <Segment label="Ansicht" wert={teil}
        optionen={[{ wert: 'form', text: 'Form' }, { wert: 'tempo', text: 'Tempo und Prognose' }]}
        onWahl={w => gehe({ bereich: 'form', detail: w === 'tempo' ? 'tempo' : undefined })} />
      {teil === 'form' ? (
        <div className="mc-alt">
          <Analysis teil="form" settings={settings} effectiveVdot={effectiveVdot} syncedFtp={syncedFtp} syncedThreshold={syncedThreshold}
            onGoToSettings={() => gehe({ bereich: 'profil' })} />
        </div>
      ) : (
        <>
          <Karte>
            <Kennzahl wert={effectiveVdot.toFixed(1).replace('.', ',')} name="VDOT"
              zusatz={vdotSynchron ? 'vom Mac berechnet' : 'lokaler Wert'} />
          </Karte>
          <div className="mc-alt">
            <VdotPaces settings={settings} effectiveVdot={effectiveVdot} syncedFtp={syncedFtp} syncedThreshold={syncedThreshold} usingDefaultVdot={usingDefaultVdot} />
          </div>
        </>
      )}
    </>
  )
}
