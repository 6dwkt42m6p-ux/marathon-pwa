// Inhalt: Trainingsplan-Sicht der PWA auf den Desktop-Plan aus sync.json (T-024/T-078).
// Zweck: aktuelle Woche/Session finden, Staleness, Plan-Abweichung (T-014), Countdown.
// Einstieg: planWithOverrides + applySwap (Tages-Tausch, T-333), syncedCurrentWeek, syncedWeekForDate, syncedSessionForTag, syncedSessionsForTag (T-328), isPlanStale,
//   istOptional, pflichtKm, optionalKm, optionalText, wochenPhase (T-354), weeklyPlanStatus, assessDeviation, assessDeviationForRestDay, daysUntil.
// T-169: kein lokaler Plan-Generator mehr (driftete vom Desktop ab) — fehlt der Plan,
//   zeigen Konsumenten einen expliziten Leerzustand.
// Regeln: importiert ./strava (Index) und Typen aus ./githubSync.

import { mondayOf, localISODate, DAY_TAGS, type ActivitySummary, type WorkoutClassification } from './strava'
import type { SyncedPlan, SyncedPlanWeek, SyncedPlanSession, SyncedRolle } from './githubSync'

// Re-export synced plan types for convenience in components
export type { SyncedPlan, SyncedPlanWeek, SyncedPlanSession, SyncedRolle }

// Return the current week from a synced plan — matched by today's Monday date,
// not by the is_current flag (which is baked in at generation time and goes stale).
// Falls back to is_current only when no week_start matches today's Monday.
export function syncedCurrentWeek(plan: SyncedPlan): SyncedPlanWeek | null {
  const todayMonday = localISODate(mondayOf(new Date()))
  const byDate = plan.weeks.find(w => w.week_start === todayMonday)
  if (byDate) return byDate
  return plan.weeks.find(w => w.is_current) ?? null
}

// Return the synced plan week whose week_start matches the Monday of the given date.
// Returns null if the date falls outside all synced weeks (no match = no plan for that week).
export function syncedWeekForDate(plan: SyncedPlan, date: Date): SyncedPlanWeek | null {
  const monday = localISODate(mondayOf(date))
  return plan.weeks.find(w => w.week_start === monday) ?? null
}

// T-328: Rolleneinheit (Rad/Rolle) — Feld `rolle` ist nur dort gesetzt.
export function isRolleSession(s: SyncedPlanSession): boolean {
  return !!s.rolle
}

// T-354: ausdrücklich optionale Einheit (z. B. auf Reisen). Das Feld fehlt bei allen anderen und in alten Payloads.
export function istOptional(s: SyncedPlanSession & { optional?: boolean }): boolean {
  return s.optional === true
}

/** Wochen-Soll für die Erfüllung: planned_km, bei optionalen Einheiten höchstens die km der übrigen.
 *  Zwilling von coach_sessions.mandatory_week_km. */
export function pflichtKm(week: SyncedPlanWeek): number {
  if (!week.sessions?.some(istOptional)) return week.planned_km
  const km = week.sessions.reduce((n, s) => istOptional(s) ? n : n + (s.km ?? 0), 0)
  return Math.min(week.planned_km, Math.round(km * 10) / 10)
}

export const optionalKm = (week: SyncedPlanWeek) => Math.round((week.planned_km - pflichtKm(week)) * 10) / 10

/** Zusatz hinter dem Wochen-Soll; leer ohne optionale km. */
export const optionalText = (km: number) => km > 0 ? `, dazu bis ${km.toLocaleString('de-DE')} km optional` : ''

/** Phasenname für die Anzeige: Urlaubswoche mit optionalen Läufen ist eine Reise. */
export function wochenPhase(week: SyncedPlanWeek): string {
  return /^Urlaub/.test(week.phase) && week.sessions?.some(istOptional) ? 'Reise, Laufen optional' : week.phase
}

const DAY_ORDER = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const dayRank = (tag: string) => {
  const i = DAY_ORDER.indexOf(tag)
  return i < 0 ? DAY_ORDER.length : i
}

// Einzige Stelle für den effektiven Tag (T-333), Regel wie coach_export.build_plan_payload:
// original_tag + Tausch-Map der Woche. Ein eingebackenes `tag` wird ignoriert, es kann älter sein als die Map.
// Ohne original_tag (alte Payloads) ist die Identität unbekannt: Einheit bleibt verbatim.
export function planWithOverrides(
  plan: SyncedPlan, weekMapFor: (weekStart: string) => Record<string, string> | null | undefined,
): SyncedPlan {
  return {
    ...plan,
    weeks: plan.weeks.map(w => {
      if (!w.sessions?.some(s => s.original_tag)) return w
      const map = weekMapFor(w.week_start)
      const sessions = w.sessions
        .map(s => s.original_tag ? { ...s, tag: map?.[s.original_tag] ?? s.original_tag } : s)
        .sort((a, b) => dayRank(a.tag) - dayRank(b.tag) || Number(isRolleSession(a)) - Number(isRolleSession(b)))
      return { ...w, sessions }
    }),
  }
}

// Verschiebt originalDay auf targetDay; Einheiten, die dort liegen, rücken auf den bisherigen Tag.
// `days` = Ursprungstage der Woche. Liefert nur echte Tausche (Rücktausch -> Eintrag entfällt).
export function applySwap(
  map: Record<string, string>, days: string[], originalDay: string, targetDay: string,
): Record<string, string> {
  const current = (d: string) => map[d] ?? d
  const next = { ...map }
  for (const d of days) if (d !== originalDay && current(d) === targetDay) next[d] = current(originalDay)
  next[originalDay] = targetDay
  return Object.fromEntries(Object.entries(next).filter(([from, to]) => from !== to))
}

// T-328: ALLE Einheiten eines Tags (Doppeltag), Lauf zuerst, sonst Payload-Reihenfolge.
export function syncedSessionsForTag(week: SyncedPlanWeek, tag: string): SyncedPlanSession[] {
  const list = week.sessions.filter(s => s.tag === tag)
  return [...list.filter(s => !isRolleSession(s)), ...list.filter(isRolleSession)]
}

// Session fuer die Soll/Ist-Bewertung einer Aktivitaet am Tag. Rolle wird nie als Lauf bewertet:
// Lauf-Aktivitaet -> nur Lauf-Einheit (null = kein Lauf geplant); Rad -> Rolle bevorzugt;
// ohne actType (Altaufrufer) erste Lauf-Einheit, sonst erste Einheit. null = Ruhetag.
export function syncedSessionForTag(
  week: SyncedPlanWeek, tag: string, actType?: 'run' | 'ride' | 'hike' | string,
): SyncedPlanSession | null {
  const list = syncedSessionsForTag(week, tag)
  if (list.length === 0) return null
  const run = list.find(s => !isRolleSession(s)) ?? null
  const rolle = list.find(isRolleSession) ?? null
  if (actType === 'run') return run
  if (actType === 'ride') return rolle ?? run
  return run ?? rolle
}

// T-328: eindeutiger React-Key (tag allein ist bei Doppeltagen doppelt).
export function sessionKey(s: SyncedPlanSession, index: number): string {
  return `${s.original_tag ?? s.tag}|${s.tag}|${s.typ}|${index}`
}

const ROLLE_LABELS: Record<string, string> = { lang: 'Rolle locker', kurz: 'Rolle kurz', sweetspot: 'Rolle Sweet-Spot' }

export function rolleBadgeLabel(r: SyncedRolle): string {
  return `🚴 ${ROLLE_LABELS[r.art] ?? 'Rolle'}`
}

// Vorgabe aus dem Feld `rolle`: Watt (FTP bekannt), sonst HF, sonst Gefuehl; plus Dauer.
export function rolleVorgabeText(r: SyncedRolle): string {
  const range = (a: number[]) => `${a[0]}–${a[1]}`
  const target = r.watt ? `${range(r.watt)} W` : r.hf ? `HF ${range(r.hf)} bpm` : 'nach Gefühl'
  return `${target} · ${range(r.dauer_min)} min`
}

// T-157: True when the Desktop flagged the week with a session-build error.
// Defensively truthy — any non-empty error string counts, not just the canonical value.
export function weekHasSessionError(week: SyncedPlanWeek): boolean {
  return !!week.error
}

// T-169 follow-up: "no synced plan for this week" (null) and "the plan says 0 km"
// (a real injury-break/vacation week, coach.py T-131 sets planned_km = 0.0) are
// DIFFERENT states and must never collapse into one truthiness check
// (`plannedKm > 0` alone treats a real 0-km plan the same as no plan at all).
export type WeeklyPlanStatus = 'no-plan' | 'zero-planned' | 'planned'

export function weeklyPlanStatus(plannedKm: number | null): WeeklyPlanStatus {
  if (plannedKm === null) return 'no-plan'
  if (plannedKm > 0) return 'planned'
  return 'zero-planned'
}

// Plans older than this many days are considered stale regardless of other signals.
const PLAN_STALE_DAYS = 7

// True when the local settings diverge from what the synced plan was generated with,
// or the plan itself is too old to be considered current.
export function isPlanStale(
  plan: SyncedPlan,
  localRaceDate1: string,
  localRaceDate2: string,
  syncSettings: Record<string, unknown> | null,
): boolean {
  // Kein VDOT-Vergleich: plan.vdot ist die Desktop-SSoT, settings.vdot nur Offline-Fallback (P-05).

  // Age check: plan generated more than PLAN_STALE_DAYS days ago
  if (plan.generatedAt) {
    const generatedMs = new Date(plan.generatedAt).getTime()
    if (!isNaN(generatedMs)) {
      const ageDays = (Date.now() - generatedMs) / (1000 * 60 * 60 * 24)
      if (ageDays > PLAN_STALE_DAYS) return true
    }
  }

  // Race date mismatch via sync.json settings keys raceDate1/raceDate2.
  // T-182 Phase A actually writes this block now (it was dead before — B3 in T-182: neither
  // Streamlit nor the PWA ever wrote `settings`, so this branch never fired in practice).
  // raceDate1 is `null` when Event 1 (the prep race) is disabled on the Desktop — the `d1 &&`
  // guard already treats that as "no signal" and skips the comparison, which is correct: a
  // disabled Event 1 has no date to be stale against. Covered by a dedicated test below so a
  // future cleanup pass doesn't "simplify" this into a false-positive staleness check.
  if (syncSettings) {
    const d1 = syncSettings['raceDate1'] as string | null | undefined
    const d2 = syncSettings['raceDate2'] as string | null | undefined
    if (d1 && d1 !== localRaceDate1) return true
    if (d2 && d2 !== localRaceDate2) return true
  }

  return false
}

// T-246: maschinenlesbares Pendant zu den Q/Speed-Prosastrings (Desktop coach_sessions.py:
// weekly_workout_plan `s()`-Helfer). Optional — nur Qualitäts-/Speed-Sessions setzen es,
// Easy/Longrun ohne Struktur bleiben `undefined`/`null`. Kein Konsument in T-246 (siehe T-247).
export interface WorkoutStrukturDaten {
  kind:            'intervals' | 'tempo' | 'strides' | 'longrun_ff' | 'test'
  reps:            number
  rep_m:           number | null
  rep_sec:         number | null
  target_pace_sec: number
  zone:            'I' | 'T' | 'M' | 'R'
  rest_sec:        number | null
  wu_km:           number
  cd_km:           number
}

export interface WorkoutSession {
  session:    string
  typ:        string
  distanzKm:  string | number
  vorgabe:    string
  struktur:   string
  dauerMin:   string
  hinweis:    string
  wochentag:  string
  struktur_daten?: WorkoutStrukturDaten | null
}

// ── Plan-Abweichungserkennung (T-014) ────────────────────────────────────────

export interface PlanDeviation {
  plannedLabel: string       // e.g. "Ruhetag", "Easy-DL", "Intervalle (400–800m)"
  actualType:   string       // from WorkoutClassification.workoutType or zoneCode
  actualKm:     number
  kmDelta:      number       // actual − planned (0 when rest day planned)
  coachComment: string
  badge:        'plangemäß' | 'mehr' | 'weniger' | 'ruhetag' | 'statt-rolle' | 'frei'
  badgeColor:   string
}

// Maps WorkoutSession.typ to broad intensity categories for comparison
function sessionIntensityLevel(typ: string): 'easy' | 'quality' | 'long' {
  const t = typ.toLowerCase()
  if (t.includes('qualität') || t.includes('speed') || t.includes('schärfung')) return 'quality'
  if (t.includes('ausdauer')) return 'long'
  return 'easy'
}

function classificationIntensityLevel(wt: WorkoutClassification['workoutType']): 'easy' | 'quality' {
  return (wt === 'strides' || wt === 'intervals' || wt === 'tempo' || wt === 'mixed') ? 'quality' : 'easy'
}

export function assessDeviation(
  plannedSession: WorkoutSession | null,  // null = rest day
  actual: ActivitySummary,
  classification: WorkoutClassification | null,
  tsb: number,
): PlanDeviation {
  const actualKm    = actual.distanceKm
  const tsbContext  = tsb > -10 ? 'im grünen Bereich' : 'bereits im Minus'
  const actualLabel = classification
    ? classification.workoutType.charAt(0).toUpperCase() + classification.workoutType.slice(1)
    : actual.actType === 'run' ? 'Lauf' : actual.actType === 'ride' ? 'Radfahrt' : 'Wanderung'

  // No plan for this day
  if (!plannedSession) {
    return {
      plannedLabel: 'Kein Plantag',
      actualType:   actualLabel,
      actualKm,
      kmDelta:      0,
      coachComment: 'Kein Plantag — freies Training.',
      badge:        'frei',
      badgeColor:   '#9C27B0',
    }
  }

  const plannedLabel = plannedSession.session
  const plannedKm    = typeof plannedSession.distanzKm === 'number'
    ? plannedSession.distanzKm
    : parseFloat(String(plannedSession.distanzKm)) || 0

  const plannedIntensity = sessionIntensityLevel(plannedSession.typ)
  const actualIntensity  = classification ? classificationIntensityLevel(classification.workoutType) : 'easy'

  // T-158(a): when plannedKm is non-numeric (e.g. "Renndistanz", "—") or zero, skip km-comparison.
  // pct=Infinity would produce a spurious "Deutlich mehr Volumen" badge on race/special days.
  if (plannedKm <= 0) {
    return {
      plannedLabel,
      actualType: actualLabel,
      actualKm,
      kmDelta:     0,
      coachComment: 'Sondereinheit — kein km-Soll.',
      badge:        'plangemäß',
      badgeColor:   '#4CAF50',
    }
  }

  // Rest day (no planned session typ that indicates running) → we use null session for rest
  // At this point we have a planned session, so check if it's a quality mismatch
  const kmDelta   = Math.round((actualKm - plannedKm) * 10) / 10
  const pct       = actualKm / plannedKm

  let coachComment: string
  let badge: PlanDeviation['badge']
  let badgeColor: string

  if (plannedIntensity === 'easy' && actualIntensity === 'quality') {
    // Easy or long planned but higher intensity done
    coachComment = 'Intensiver als geplant — stelle sicher dass der nächste Long Run trotzdem klappt.'
    badge = 'mehr'
    badgeColor = '#FF9800'
  } else if (pct > 1.20) {
    // >20% more km than planned
    coachComment = `Deutlich mehr Volumen als geplant — gönn dir in den nächsten 48h extra Erholung.`
    badge = 'mehr'
    badgeColor = '#FF9800'
  } else if (pct < 0.70) {
    // <70% of planned km (i.e. <-30%)
    coachComment = 'Weniger als geplant — kein Nachholen empfohlen, einfach weiter im Rhythmus.'
    badge = 'weniger'
    badgeColor = '#42A5F5'
  } else {
    // Typ + km within ±20%
    coachComment = 'Plangemäß trainiert. ✓'
    badge = 'plangemäß'
    badgeColor = '#4CAF50'
  }

  // TSB context appended for intensity-mismatch case
  if (badge === 'mehr' && plannedIntensity === 'easy' && actualIntensity === 'quality') {
    coachComment += ` TSB aktuell ${tsbContext}.`
  }

  return {
    plannedLabel,
    actualType: actualLabel,
    actualKm,
    kmDelta: Math.round(kmDelta * 10) / 10,
    coachComment,
    badge,
    badgeColor,
  }
}

// assessDeviationForRestDay: keine passende Einheit für die Aktivität — Ruhetag, oder (T-337)
// ein Lauf an einem Tag, für den nur die Rolle geplant ist.
export function assessDeviationForRestDay(
  actual: ActivitySummary,
  tsb: number,
  rollePlanned = false,
): PlanDeviation {
  const tsbContext  = tsb > -10 ? 'im grünen Bereich' : 'bereits im Minus'
  const actualLabel = actual.actType === 'run' ? 'Lauf' : actual.actType === 'ride' ? 'Radfahrt' : 'Wanderung'
  return {
    plannedLabel: rollePlanned ? 'Rolle (Rad)' : 'Ruhetag',
    actualType:   actualLabel,
    actualKm:     actual.distanceKm,
    kmDelta:      actual.distanceKm,
    coachComment: rollePlanned
      ? 'Lauf statt Rolle — mehr Laufbelastung als geplant, beobachte die Erholung.'
      : `Training statt Ruhetag — TSB aktuell ${tsbContext}, beobachte die Erholung.`,
    badge:        rollePlanned ? 'statt-rolle' : 'ruhetag',
    badgeColor:   '#FFC107',
  }
}

// Plan-Check der jüngsten Aktivität gegen ihre Einheit der laufenden Woche (T-014).
export function letzterPlanCheck(week: SyncedPlanWeek | null, act: ActivitySummary | null, tsb: number): PlanDeviation | null {
  // T-157: no deviation assessment when Desktop couldn't build sessions — week has no usable plan
  if (!act || !week || weekHasSessionError(week)) return null
  // Lokale ISO-Tage vergleichen: new Date('YYYY-MM-DD') wäre UTC und westlich davon der Sonntag (T-333).
  if (week.week_start !== localISODate(mondayOf(act.date))) return null
  const tag         = DAY_TAGS[act.date.getDay()]
  // T-328: Rolle nie als Lauf bewerten — Auswahl nach Aktivitaetstyp
  const planSession = syncedSessionForTag(week, tag, act.actType)
  if (!planSession) return assessDeviationForRestDay(act, tsb, syncedSessionsForTag(week, tag).some(isRolleSession))
  return assessDeviation({
    session:   planSession.typ,
    typ:       planSession.typ,
    distanzKm: planSession.km ?? 0,
    vorgabe:   planSession.vorgabe,
    struktur:  planSession.struktur,
    dauerMin:  planSession.dauer,
    hinweis:   planSession.hinweis,
    wochentag: planSession.tag,
  }, act, null, tsb)
}

// Kalendertage von `now` bis `date` (lokal). Math.round statt ceil: ueber den DST-Wechsel
// ist die Differenz 24h±1h, ceil lieferte dort einen Tag zu viel (P-13).
export function daysUntil(date: Date, now: Date = new Date()): number {
  const today = new Date(now); today.setHours(0, 0, 0, 0)
  const day = new Date(date); day.setHours(0, 0, 0, 0)
  return Math.round((day.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
}
