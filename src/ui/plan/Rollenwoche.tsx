// Inhalt: Rollentrainer für eine Woche aus- und wieder einplanen (T-351, Regel am Mac: roll_weeks.py).
// Regeln: nur laufende und kommende Wochen; die Einheiten selbst ändert erst der neue Plan vom Mac.

import { statusOf, useAppSettings } from '../../lib/appSettings'
import { saveAppSettings } from '../../lib/syncActions'
import { isRolleSession, type SyncedPlanWeek } from '../../lib/plan'
import { StatusText } from '../profil/Einstellung'

export default function Rollenwoche({ montag, plan, vergangen }: { montag: string; plan: SyncedPlanWeek; vergangen: boolean }) {
  const stand = useAppSettings()
  const liste = stand.values?.roll_off
  const offen = stand.offen.filter(m => montag in ((m.changes.roll_off ?? {}) as object))
  const aus = Array.isArray(liste) ? liste.includes(montag) : !!plan.roll_off
  const schaltbar = !vergangen && Array.isArray(liste) && (aus || !!plan.roll_off || offen.length > 0 || plan.sessions.some(isRolleSession))
  // Offenes zählt nur für diese Woche; eine Ablehnung nennt keine Woche und erscheint deshalb bei jeder.
  const status = statusOf(['roll_off'], { ...stand, offen })
  return (
    <>
      {plan.roll_off && <div className="mc-m">Ohne Rollentrainer geplant, die Radeinheiten entfallen.</div>}
      {schaltbar && (
        <div className="mc-links">
          <button type="button" onClick={() => void saveAppSettings({ roll_off: { [montag]: !aus } })}>
            {aus ? 'Rollentrainer wieder einplanen' : 'Diese Woche ohne Rollentrainer'}
          </button>
        </div>
      )}
      {schaltbar && <StatusText status={status} />}
    </>
  )
}
