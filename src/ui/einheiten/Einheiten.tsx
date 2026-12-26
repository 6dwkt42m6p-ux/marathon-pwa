// Inhalt: Bereich Einheiten; Liste mit Detailfeld. Bis T-349 die alte Coach-Auswertung.

import { lazy, useState } from 'react'
import { createPortal } from 'react-dom'
import Detailfeld from '../bausteine/Detailfeld'
import type { BereichProps } from '../shell/types'

const Analysis = lazy(() => import('../../components/Analysis'))

export default function Einheiten({ settings, effectiveVdot, syncedFtp, syncedThreshold, route, gehe, schliesse }: BereichProps) {
  const [platz, setPlatz] = useState<HTMLDivElement | null>(null)
  const offenId = route.detail ? Number(route.detail) : null
  return (
    <div className="mc-neben">
      <div className="mc-alt">
        <Analysis teil="einheiten" settings={settings} effectiveVdot={effectiveVdot} syncedFtp={syncedFtp} syncedThreshold={syncedThreshold}
          onGoToSettings={() => gehe({ bereich: 'profil' })}
          offenId={offenId}
          onOffen={id => id === offenId ? schliesse('einheiten') : gehe({ bereich: 'einheiten', detail: String(id) })}
          detailRahmen={(kopf, inhalt) => platz && createPortal(
            <Detailfeld key={offenId} titel={kopf.titel} unter={kopf.unter} onZu={() => schliesse('einheiten')}>
              <div className="mc-alt">{inhalt}</div>
            </Detailfeld>,
            platz,
          )} />
      </div>
      <div className="mc-platz" ref={setPlatz} />
    </div>
  )
}
