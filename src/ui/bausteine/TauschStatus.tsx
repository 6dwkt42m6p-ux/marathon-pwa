// Inhalt: Zustand nach dem Verschieben: ausstehend/Fehler, Rückgängig, Zurücksetzen.

import SaveStatus from '../../components/SaveStatus'
import type { Tausch } from '../shell/useTausch'

export default function TauschStatus({ tausch }: { tausch: Tausch }) {
  return (
    <div className="mc-tauschstatus">
      <SaveStatus weekKey={tausch.weekKey} onRetry={tausch.speichere} schlicht />
      {tausch.meldung && <div className="mc-m" role="status">{tausch.meldung}</div>}
      {(tausch.rueckgaengig || tausch.verschoben) && (
        <div className="mc-links">
          {tausch.rueckgaengig && <button type="button" onClick={tausch.rueckgaengig}>Rückgängig</button>}
          {tausch.verschoben && <button type="button" onClick={tausch.zuruecksetzen}>Alle Verschiebungen zurücksetzen</button>}
        </div>
      )}
    </div>
  )
}
