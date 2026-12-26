// Inhalt: Bereich Plan; offene Woche aus der Adresse. Bis T-348 die alte Tabelle.

import TrainingPlan from '../../components/TrainingPlan'
import type { BereichProps } from '../shell/types'
import { isoWoche } from '../shell/route'

export default function Plan({ settings, activitiesVersion, route, gehe, schliesse }: BereichProps) {
  return (
    <div className="mc-alt">
      <TrainingPlan settings={settings} activitiesVersion={activitiesVersion} wochenWahl={{
        istOffen: montag => isoWoche(montag) === route.detail,
        schalte: montag => isoWoche(montag) === route.detail
          ? schliesse('plan')
          : gehe({ bereich: 'plan', detail: isoWoche(montag) }),
      }} />
    </div>
  )
}
