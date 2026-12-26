// Inhalt: Bereich Heute; bis T-347 die alte Komponente im neuen Rahmen.

import TodayWorkout from '../../components/TodayWorkout'
import type { BereichProps } from '../shell/types'

export default function Heute({ settings, activitiesVersion, effectiveVdot, syncedFtp, syncedThreshold }: BereichProps) {
  return (
    <div className="mc-alt">
      <TodayWorkout settings={settings} activitiesVersion={activitiesVersion} effectiveVdot={effectiveVdot} syncedFtp={syncedFtp} syncedThreshold={syncedThreshold} />
    </div>
  )
}
