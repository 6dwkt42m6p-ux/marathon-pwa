// Inhalt: Verschieben/Tauschen einer Woche, mit Rückgängig.
// Regeln: Tausch-Logik aus lib/plan (applySwap), Schreibweg aus hooks/useWochenTausch (Warteschlange T-260);
//   vergangene Wochen ändert nichts; auf der Gerätekopie gesperrt (ein Tausch überschreibt die ganze Woche); Rückgängig nur auf dem selbst erzeugten Stand (undoWeekSwap).

import { useState } from 'react'
import { applySwap, type SyncedPlanWeek } from '../../lib/plan'
import { istVergangen, type Verschieberegel } from '../../lib/planAnsicht'
import { sameMap } from '../../lib/storage'
import { undoWeekSwap } from '../../lib/syncActions'
import { useWochenTausch } from '../../hooks/useWochenTausch'
import type { PlanDaten } from './usePlanDaten'

type Map = Record<string, string>
const GEAENDERT = 'Die Woche wurde inzwischen geändert, Rückgängig ist nicht mehr möglich.'
const NUR_KOPIE = 'Verschieben geht wieder, sobald der aktuelle Plan geladen ist.'
const UNGEPRUEFT = 'Rückgängig ging nicht, der aktuelle Stand ist nicht abrufbar. Bitte mit Verbindung erneut versuchen.'

export function useTausch(daten: PlanDaten, woche: SyncedPlanWeek | null) {
  const weekKey = woche?.week_start ?? 'noweek'
  const speichere = useWochenTausch(weekKey, daten.setWeekMap)
  const map: Map = daten.data?.weekOverrides?.[weekKey] ?? {}
  const nurLesen = daten.ausKopie || (!!woche && istVergangen(woche.week_start))
  const [davor, setDavor] = useState<{ weekKey: string; map: Map; eigen: Map } | null>(null)
  const [meldung, setMeldung] = useState<{ weekKey: string; text: string } | null>(null)

  function aendere(neu: Map) {
    setMeldung(null)
    setDavor({ weekKey, map, eigen: neu })
    speichere(neu)
  }

  async function nimmZurueck(stand: NonNullable<typeof davor>) {
    setDavor(null)
    const erg = sameMap(map, stand.eigen) ? await undoWeekSwap(weekKey, stand.eigen, stand.map) : 'ueberholt'
    if (erg === 'ok') daten.setWeekMap(weekKey, stand.map)
    else {
      if (erg === 'ungeprueft') setDavor(stand)
      setMeldung({ weekKey, text: erg === 'ueberholt' ? GEAENDERT : UNGEPRUEFT })
    }
  }

  return {
    weekKey,
    speichere,
    nurLesen,
    regel: (r: Verschieberegel | null): Verschieberegel | null => r?.sperre === null && daten.ausKopie ? { sperre: NUR_KOPIE } : r,
    meldung: meldung?.weekKey === weekKey ? meldung.text : null,
    verschoben: !nurLesen && Object.entries(map).some(([von, nach]) => von !== nach),
    // T-328: Doppeltag-Einheiten teilen den Ursprungstag und wandern gemeinsam.
    verschiebe: (von: string, nach: string) =>
      aendere(applySwap(map, (woche?.sessions ?? []).map(s => s.original_tag ?? s.tag), von, nach)),
    zuruecksetzen: () => aendere({}),
    rueckgaengig: !nurLesen && davor?.weekKey === weekKey ? () => void nimmZurueck(davor) : null,
  }
}

export type Tausch = ReturnType<typeof useTausch>
