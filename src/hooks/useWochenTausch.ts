// Inhalt: Schreibwege von Heute (alte und neue Ansicht): Wochen-Tausch und Neuberechnungs-Wunsch.
// Einstieg: useWochenTausch(weekKey, setWeekMap) -> speichere(map); usePlanNeuberechnung(settings).

import { useCallback, useEffect, useRef } from 'react'
import { saveWeekSwap, pushPlanRecomputeRequest } from '../lib/syncActions'
import type { AppSettings } from '../lib/storage'

// T-260 P-06: pending = "not yet successfully pushed"; saveWeekSwap pushes and clears it via stamp, so a
// late-resolving older push cannot clear the marker of a newer edit.
export function useWochenTausch(weekKey: string, setWeekMap: (weekKey: string, map: Record<string, string>) => void) {
  return useCallback((map: Record<string, string>) => {
    void saveWeekSwap(weekKey, map)  // Ausgang steht in weekSaveStatus
    setWeekMap(weekKey, map)
  }, [weekKey, setWeekMap])
}

// T-024: plan-relevant input fingerprint — when this changes, request recompute
function planInputFingerprint(s: AppSettings): string {
  return [s.vdot, s.currentWeeklyKm, s.runsPerWeek, s.raceType1, s.raceDate1, s.raceType2, s.raceDate2, s.preRaceEnabled, s.experience].join('|')
}

export function usePlanNeuberechnung(settings: AppSettings) {
  const prevFingerprintRef = useRef<string | null>(null)
  useEffect(() => {
    const fp = planInputFingerprint(settings)
    if (prevFingerprintRef.current === null) {
      // First render — just record fingerprint
      prevFingerprintRef.current = fp
      return
    }
    if (fp === prevFingerprintRef.current) return
    // Settings changed — request recompute
    prevFingerprintRef.current = fp
    // Fire-and-forget: best effort, non-critical (T-282: fetch(force) → push mit 409-Rebuild;
    // T-297: Token-Policy liegt in lib/syncActions).
    pushPlanRecomputeRequest().catch(() => { /* non-critical */ })
  }, [settings])
}
