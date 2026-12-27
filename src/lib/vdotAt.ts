// Inhalt: VDOT des Laufdatums aus den synchronisierten Testlaeufen (T-344).
// Zweck: ein neuer Test aendert die Erkennung aelterer Laeufe nicht.
// Einstieg: testVdotAnchors, vdotAt.
// Paritaet: Zwilling von coach_plan.test_vdot_anchors und coach_analysis.vdot_at (Python = Referenz).
//   Der Desktop liefert je Test `date/applied/appliedVdot`; Eintraege ohne diese Felder (alter Sync)
//   sind kein Anker. Ein als Anker zaehlendes Rennen liefert der Desktop als `testRuns.race`.
// Regeln: keine Imports.

export interface VdotAnchor { date: string; vdot: number }

export interface SyncedTestRun {
  vdot: number
  reliable?: boolean
  date?: string
  applied?: boolean
  appliedVdot?: number | null
}

const isoDay = (x: unknown): string | null => {
  const s = String(x ?? '').slice(0, 10)
  const ms = Date.parse(s)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(s) ? s : null
}

/** Angewendete VDOT-Messungen mit Datum, chronologisch. Rennen zaehlt nicht unter dem gueltigen Test. */
export function testVdotAnchors(
  testRuns: Record<string, SyncedTestRun> | null | undefined,
  raceDate?: string | null,
  raceVdot?: number | null,
): VdotAnchor[] {
  const anchors: VdotAnchor[] = []
  for (const e of Object.values(testRuns ?? {})) {
    const date = isoDay(e?.date)
    const vdot = Number(e?.appliedVdot || e?.vdot)
    if (date && e.applied && Number.isFinite(vdot)) anchors.push({ date, vdot })
  }
  anchors.sort((a, b) => a.date.localeCompare(b.date))
  const day = isoDay(raceDate), race = Number(raceVdot ?? NaN)
  if (!day || !(race > 0)) return anchors
  const before = anchors.filter(a => a.date <= day)
  if (before.length && race < before[before.length - 1].vdot) return anchors
  return [...anchors, { date: day, vdot: race }].sort((a, b) => a.date.localeCompare(b.date))
}

/** Juengster Anker mit Datum <= `when`, sonst der aelteste, sonst `current`. */
export function vdotAt<T extends number | null>(
  when: string | null | undefined,
  anchors: VdotAnchor[] | null | undefined,
  current: T,
): number | T {
  const day = isoDay(when)
  if (!day || !anchors?.length) return current
  const past = anchors.filter(a => a.date <= day)
  return (past.length ? past[past.length - 1] : anchors[0]).vdot
}
