// Inhalt: Zustand nach dem Verschieben: ausstehend/Fehler, Rückgängig, Zurücksetzen.

import SaveStatus from '../../components/SaveStatus'
import { darfZuruecksetzen, type PlanTag } from '../../lib/planAnsicht'
import type { Tausch } from '../shell/useTausch'

export default function TauschStatus({ tausch, tage }: { tausch: Tausch; tage: PlanTag[] }) {
  const zurueck = tausch.verschoben && darfZuruecksetzen(tage)
  return (
    <div className="mc-tauschstatus">
      <SaveStatus weekKey={tausch.weekKey} onRetry={tausch.speichere} schlicht />
      {tausch.meldung && <div className="mc-m" role="status">{tausch.meldung}</div>}
      {(tausch.rueckgaengig || zurueck) && (
        <div className="mc-links">
          {tausch.rueckgaengig && <button type="button" onClick={tausch.rueckgaengig}>Rückgängig</button>}
          {zurueck && <button type="button" onClick={tausch.zuruecksetzen}>Alle Verschiebungen zurücksetzen</button>}
        </div>
      )}
    </div>
  )
}
