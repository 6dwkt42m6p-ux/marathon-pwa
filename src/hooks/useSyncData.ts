// Inhalt: Gemeinsamer Lesezugriff von Heute, Plan und Analyse auf sync.json (T-333).
// Einstieg: useSyncData() -> { data, plan, loading, ausKopie, setWeekMap }; `plan` trägt bereits die effektiven Tage.
// Regeln: data.weekOverrides ist die Momentaufnahme Remote + ungepushte lokale Wochen, plan leitet sich nur daraus ab.
//   Liest nur: Pending-Marker enden in Push/Flush/App-Start/-Rückkehr, nie beim Tab-Wechsel gegen den Cache.
//   ausKopie: Anzeige stammt aus der Gerätekopie. Sie ändert keine Warteschlange und ist keine Grundlage für Tausche.
//   Lädt bei App-Rückkehr und `online` neu (T-335).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchSync, fetchSyncFresh, ladeSyncKopie, letzterStand, onAppResume, type SyncData } from '../lib/githubSync'
import { planWithOverrides } from '../lib/plan'
import { effectiveWeekOverrides } from '../lib/storage'
import { adoptSettings } from '../lib/appSettings'
import { adoptRunLabels, useRunLabels } from '../lib/runLabels'
import { withoutLabelledTests } from '../lib/strava/labels'

const mitTauschen = (data: SyncData): SyncData => ({ ...data, weekOverrides: effectiveWeekOverrides(data.weekOverrides) })

export function useSyncData() {
  const [{ data, ausKopie }, setStand] = useState<{ data: SyncData | null; ausKopie: boolean }>(() => {
    const sitzung = letzterStand()
    return { data: sitzung && mitTauschen(sitzung), ausKopie: false }
  })
  const [loading, setLoading] = useState(data === null)

  useEffect(() => {
    let mounted = true
    let frisch = letzterStand() !== null
    const kopie = frisch ? Promise.resolve() : ladeSyncKopie().then(k => {
      if (!mounted || frisch || !k) return
      setStand({ data: mitTauschen(k.data), ausKopie: true })
      setLoading(false)
    })
    const load = (request: typeof fetchSync) => request()
      .then(result => {
        if (!mounted || !result) return
        frisch = true
        adoptRunLabels(result.data)  // T-348
        adoptSettings(result.data)   // T-351
        setStand({ data: mitTauschen(result.data), ausKopie: false })
      })
      .catch(() => { /* bisheriger Stand bleibt; den Fehler zeigt der Rahmen (syncKopie) */ })
      .then(() => frisch ? undefined : kopie)  // erst dann steht fest, dass es nichts zu zeigen gibt
      .finally(() => { if (mounted) setLoading(false) })
    void load(fetchSync)
    const unsubscribe = onAppResume(() => void load(fetchSyncFresh))
    return () => { mounted = false; unsubscribe() }
  }, [])

  const syncedPlan = data?.plan
  const weekOverrides = data?.weekOverrides
  const plan = useMemo(
    () => syncedPlan ? planWithOverrides(syncedPlan, wk => weekOverrides?.[wk]) : null,
    [syncedPlan, weekOverrides],
  )

  // Eigener Tausch gilt sofort, ohne auf den Push zu warten.
  const setWeekMap = useCallback((weekKey: string, map: Record<string, string>) => {
    setStand(s => s.data ? { ...s, data: { ...s.data, weekOverrides: { ...s.data.weekOverrides, [weekKey]: map } } } : s)
  }, [])

  // T-348: vom Nutzer anders gekennzeichnete Läufe gelten nirgends als Testlauf.
  const labels = useRunLabels()
  const sichtbar = useMemo(
    () => data && { ...data, testRuns: withoutLabelledTests(data.testRuns, labels) }, [data, labels])

  return { data: sichtbar, plan, loading, ausKopie, setWeekMap }
}
