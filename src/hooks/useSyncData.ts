// Inhalt: Gemeinsamer Lesezugriff von Heute, Plan und Analyse auf sync.json (T-333).
// Einstieg: useSyncData() -> { data, plan, loading, setWeekMap }; `plan` trägt bereits die effektiven Tage.
// Regeln: data.weekOverrides ist die Momentaufnahme Remote + ungepushte lokale Wochen, plan leitet sich nur daraus ab.
//   Liest nur: Pending-Marker enden in Push/Flush/App-Start/-Rückkehr, nie beim Tab-Wechsel gegen den Cache.
//   Lädt bei App-Rückkehr und `online` neu (T-335).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchSync, fetchSyncFresh, onAppResume, type SyncData } from '../lib/githubSync'
import { planWithOverrides } from '../lib/plan'
import { effectiveWeekOverrides } from '../lib/storage'
import { adoptSettings } from '../lib/appSettings'
import { adoptRunLabels, useRunLabels } from '../lib/runLabels'
import { withoutLabelledTests } from '../lib/strava/labels'

export function useSyncData() {
  const [data, setData] = useState<SyncData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    const load = (request: typeof fetchSync) => request()
      .then(result => {
        if (!mounted || !result) return
        adoptRunLabels(result.data)  // T-348
        adoptSettings(result.data)   // T-351
        setData({ ...result.data, weekOverrides: effectiveWeekOverrides(result.data.weekOverrides) })
      })
      .catch(() => { /* offline: bisheriger Stand bzw. Leerzustand bleibt */ })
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
    setData(d => d && { ...d, weekOverrides: { ...d.weekOverrides, [weekKey]: map } })
  }, [])

  // T-348: vom Nutzer anders gekennzeichnete Läufe gelten nirgends als Testlauf.
  const labels = useRunLabels()
  const sichtbar = useMemo(
    () => data && { ...data, testRuns: withoutLabelledTests(data.testRuns, labels) }, [data, labels])

  return { data: sichtbar, plan, loading, setWeekMap }
}
