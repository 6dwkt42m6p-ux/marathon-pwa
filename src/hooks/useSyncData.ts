// Inhalt: Gemeinsamer Lesezugriff von Heute, Plan und Analyse auf sync.json (T-333).
// Einstieg: useSyncData() -> { data, plan, loading, setWeekMap }; `plan` trägt bereits die effektiven Tage.
// Regeln: data.weekOverrides ist die Momentaufnahme Remote + ungepushte lokale Wochen, plan leitet sich nur daraus ab.
//   Liest nur: Pending-Marker enden in Push/Flush/App-Start, nie beim Tab-Wechsel gegen den Cache.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchSync, type SyncData } from '../lib/githubSync'
import { planWithOverrides } from '../lib/plan'
import { effectiveWeekOverrides } from '../lib/storage'

export function useSyncData() {
  const [data, setData] = useState<SyncData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    fetchSync()
      .then(result => {
        if (!mounted || !result) return
        setData({ ...result.data, weekOverrides: effectiveWeekOverrides(result.data.weekOverrides) })
      })
      .catch(() => { /* offline: Konsumenten zeigen ihren Leerzustand */ })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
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

  return { data, plan, loading, setWeekMap }
}
