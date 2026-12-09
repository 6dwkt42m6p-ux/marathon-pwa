// Inhalt: Rollen-Badge + Vorgabe (HF/Watt) aus dem Payload-Feld `rolle` (T-328, D-080/D-086).
// Einstieg: default export RolleBadge; rendert nichts fuer Laufeinheiten.
import { rolleBadgeLabel, rolleVorgabeText } from '../lib/plan'
import type { SyncedPlanSession } from '../lib/plan'

export default function RolleBadge({ session }: { session: SyncedPlanSession }) {
  if (!session.rolle) return null
  return (
    <span className="rolle-badge" title={rolleVorgabeText(session.rolle)}>
      {rolleBadgeLabel(session.rolle)} · {rolleVorgabeText(session.rolle)}
    </span>
  )
}
