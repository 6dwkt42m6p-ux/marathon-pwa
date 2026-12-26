// Inhalt: Verschieben/Tauschen einer Woche in der neuen Ansicht, mit Rückgängig.
// Regeln: Tausch-Logik aus lib/plan (applySwap), Schreibweg aus hooks/useWochenTausch (Warteschlange T-260).

import { useState } from 'react'
import { applySwap, type SyncedPlanWeek } from '../../lib/plan'
import { useWochenTausch } from '../../hooks/useWochenTausch'
import type { PlanDaten } from './usePlanDaten'

export function useTausch(daten: PlanDaten, woche: SyncedPlanWeek | null) {
  const weekKey = woche?.week_start ?? 'noweek'
  const speichere = useWochenTausch(weekKey, daten.setWeekMap)
  const map = daten.data?.weekOverrides?.[weekKey] ?? {}
  const [davor, setDavor] = useState<{ weekKey: string; map: Record<string, string> } | null>(null)

  function aendere(neu: Record<string, string>) {
    setDavor({ weekKey, map })
    speichere(neu)
  }

  return {
    weekKey,
    speichere,
    verschoben: Object.entries(map).some(([von, nach]) => von !== nach),
    // T-328: Doppeltag-Einheiten teilen den Ursprungstag und wandern gemeinsam.
    verschiebe: (von: string, nach: string) =>
      aendere(applySwap(map, (woche?.sessions ?? []).map(s => s.original_tag ?? s.tag), von, nach)),
    zuruecksetzen: () => aendere({}),
    rueckgaengig: davor?.weekKey === weekKey ? () => { setDavor(null); speichere(davor.map) } : null,
  }
}

export type Tausch = ReturnType<typeof useTausch>
