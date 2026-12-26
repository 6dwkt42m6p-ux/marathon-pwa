// Inhalt: Plan-Tab — Wochentabelle des Desktop-Plans mit Ist-Km.
// Einstieg: default export TrainingPlan; SyncedPlanTable/SyncedPlanRow (verbatim, T-024).

import { useState, useMemo, useEffect, useRef } from 'react'
import { weekHasSessionError, isPlanStale, sessionKey } from '../lib/plan'
import RolleBadge from './RolleBadge'
import { getCachedActivities, parseRuns, computeWeeklyStats, mondayOf, localISODate } from '../lib/strava'
import type { SyncedPlan, SyncedPlanWeek } from '../lib/githubSync'
import { useSyncData } from '../hooks/useSyncData'
import type { AppSettings } from '../lib/storage'

interface Props {
  settings: AppSettings
  // Incremented by App after every successful syncActivities — triggers cache re-read
  activitiesVersion?: number
  // T-346: offene Woche von außen (Hash-Adresse der neuen Ansicht); ohne Angabe klappt jede Zeile selbst.
  wochenWahl?: WochenWahl
}

interface WochenWahl {
  istOffen: (weekStart: string) => boolean
  schalte: (weekStart: string) => void
}

const PHASE_COLORS: Record<string, string> = {
  'Basis':            '#42A5F5',
  'Aufbau':           '#FFC107',
  'Peak':             '#FF9800',
  'Tapering':         '#9C27B0',
  'HM-Tapering':      '#AB47BC',
  'HM-Erholung':      '#4CAF50',
  'Halbmarathon':     '#e53935',
  'Renntag':          '#e53935',
  'Urlaub':           '#26C6DA',
}

function phaseColor(phase: string): string {
  const base = phase.split(' ')[0].split('(')[0].trim()
  return PHASE_COLORS[base] || '#9E9E9E'
}

export default function TrainingPlan({ settings, activitiesVersion = 0, wochenWahl }: Props) {
  const { data: syncData, plan: syncedPlan, loading: syncLoading } = useSyncData()
  const syncSettings           = syncData?.settings ?? null
  const planRecomputeRequested = syncData?.planRecomputeRequested ?? false
  // T-184: explicit useMemo dep below — a sync resolving after the first render must recompute.
  const syncedActivityTemps    = syncData?.activityTemps

  // Re-read cache when App signals a fresh Strava sync (activitiesVersion bump).
  // No longer tied to syncedPlan (Mac-push timing).
  const cached = useMemo(() => getCachedActivities(), [activitiesVersion])  // eslint-disable-line react-hooks/exhaustive-deps
  const runs   = useMemo(() => parseRuns(cached, syncedActivityTemps), [cached, syncedActivityTemps])
  const weeklyStats = useMemo(() => computeWeeklyStats(runs), [runs])
  const actualKmMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const w of weeklyStats) map.set(localISODate(w.weekStart), w.actualKm)
    return map
  }, [weeklyStats])

  // Staleness check
  const stale = syncedPlan
    ? isPlanStale(syncedPlan, settings.raceDate1, settings.raceDate2, syncSettings)
    : false

  if (syncLoading) {
    return (
      <div className="tab-content">
        <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--text-2)', fontSize: '13px' }}>
          Plan wird geladen…
        </div>
      </div>
    )
  }

  // ── Synced plan present → render verbatim ───────────────────────────────────
  if (syncedPlan) {
    return (
      <div className="tab-content">
        {/* Status banners */}
        {(stale || planRecomputeRequested) && (
          <div style={{
            background: '#FF980020',
            border: '1px solid #FF980055',
            borderRadius: '8px',
            padding: '8px 12px',
            fontSize: '12px',
            color: '#FF9800',
            marginBottom: '8px',
          }}>
            ⚠️ Plan ggf. veraltet — am Desktop aktualisieren
          </div>
        )}

        <SyncedPlanTable
          plan={syncedPlan}
          actualKmMap={actualKmMap}
          wochenWahl={wochenWahl}
        />

        <div style={{ fontSize: '11px', color: 'var(--text-2)', textAlign: 'right', marginTop: '4px' }}>
          Erstellt {new Date(syncedPlan.generatedAt).toLocaleDateString('de-AT')} · VDOT {syncedPlan.vdot}
        </div>
      </div>
    )
  }

  // ── No synced plan — clear empty state, no fabricated numbers (T-169) ───────
  // The old local Pfitzinger-fork preview produced invalid plans (no taper,
  // inverted periodization) and was removed. sync.json (Desktop) is the only source.
  return (
    <div className="tab-content">
      <div className="strava-connect" style={{ padding: '32px 0' }}>
        <div className="strava-logo">📋</div>
        <h3>Noch kein Trainingsplan</h3>
        <p>
          Öffne die Trainingscoach-App am Desktop, erstelle im Trainingsplan-Tab
          deinen Plan und synchronisiere ihn — er erscheint danach automatisch hier.
        </p>
      </div>
    </div>
  )
}

// ── Synced-plan table (T-024: verbatim render) ──────────────────────────────

interface SyncedPlanTableProps {
  plan:         SyncedPlan
  actualKmMap:  Map<string, number>
  wochenWahl?:  WochenWahl
}

function SyncedPlanTable({ plan, actualKmMap, wochenWahl }: SyncedPlanTableProps) {
  return (
    <div className="plan-table">
      {plan.weeks.map(week => (
        <SyncedPlanRow key={week.week_nr} week={week} actualKm={actualKmMap.get(week.week_start)} wochenWahl={wochenWahl} />
      ))}
    </div>
  )
}

interface SyncedPlanRowProps {
  week:     SyncedPlanWeek
  actualKm: number | undefined
  wochenWahl?: WochenWahl
}

function SyncedPlanRow({ week, actualKm, wochenWahl }: SyncedPlanRowProps) {
  const [lokalOffen, setLokalOffen] = useState(false)
  const expanded = wochenWahl ? wochenWahl.istOffen(week.week_start) : lokalOffen
  const toggle = () => wochenWahl ? wochenWahl.schalte(week.week_start) : setLokalOffen(e => !e)
  // Direktaufruf einer Woche: hinscrollen (nur beim ersten Anzeigen).
  const zeile = useRef<HTMLDivElement>(null)
  const startOffen = useRef(Boolean(wochenWahl?.istOffen(week.week_start)))
  useEffect(() => { if (startOffen.current) zeile.current?.scrollIntoView?.({ block: 'start' }) }, [])
  const color     = phaseColor(week.phase)
  const dateStr   = new Date(week.week_start).toLocaleDateString('de-AT', { day: '2-digit', month: 'short' })
  const kmDiffPct = actualKm !== undefined && week.planned_km > 0
    ? Math.abs(actualKm - week.planned_km) / week.planned_km
    : 0
  // Use date-based current-week detection — is_current flag is stale after generation day
  const todayMonday = localISODate(mondayOf(new Date()))
  const isCurrent = week.week_start === todayMonday
  // String comparison is DST-safe: week_start is YYYY-MM-DD (local), todayMonday is local too.
  const isPast    = !isCurrent && week.week_start < todayMonday
  const plannedColor = actualKm !== undefined && isPast && kmDiffPct > 0.2
    ? (actualKm < week.planned_km ? '#FF9800' : '#4CAF50')
    : color

  // Session summary line (verbatim typ values joined)
  const sessionSummary = week.sessions
    .filter(s => s.km !== null)
    .map(s => s.typ)
    .join(', ')

  return (
    <>
      <div
        className={`plan-row ${isCurrent ? 'current' : ''} ${isPast ? 'past' : ''}`}
        ref={zeile}
        onClick={toggle}
        style={{ cursor: 'pointer' }}
        {...(wochenWahl && {
          role: 'button', tabIndex: 0, 'aria-expanded': expanded,
          onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } },
        })}
      >
        <div className="plan-row-left">
          <span className="plan-week">W{week.week_nr}</span>
          <span className="plan-date">{dateStr}</span>
        </div>
        <div className="plan-row-center">
          <div className="plan-phase-badge" style={{ borderLeftColor: color }}>
            {week.phase}
          </div>
          <div className="plan-workouts">{sessionSummary}</div>
        </div>
        <div className="plan-row-right">
          <span className="plan-km" style={{ color: plannedColor }}>{week.planned_km}</span>
          <span className="plan-km-unit">km</span>
          {actualKm !== undefined && (
            <span style={{ fontSize: '10px', color: 'var(--text-2)' }}>
              {actualKm}
            </span>
          )}
          <span style={{ fontSize: '11px', color: 'var(--text-2)', marginLeft: 4 }}>
            {expanded ? '▲' : '▼'}
          </span>
        </div>
      </div>

      {/* T-157: Error hint when Desktop flagged session build failure */}
      {weekHasSessionError(week) && (
        <div style={{
          background: '#FF980020',
          border: '1px solid #FF980055',
          borderRadius: '8px',
          padding: '8px 12px',
          fontSize: '12px',
          color: '#FF9800',
          margin: '4px 0',
        }}>
          ⚠️ Einheiten für diese Woche konnten nicht erzeugt werden — Desktop prüfen
        </div>
      )}

      {/* Expanded: show all sessions verbatim */}
      {expanded && (
        <div style={{ paddingLeft: '12px', paddingRight: '12px', paddingBottom: '8px' }}>
          {week.sessions.map((s, i) => (
            <div key={sessionKey(s, i)} className="plan-session" style={{
              borderLeft: `2px solid ${color}`,
              paddingLeft: '10px',
              marginBottom: '8px',
              fontSize: '12px',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                <span style={{ fontWeight: 700, color }}>{s.tag}</span>
                <span style={{ color: 'var(--text-2)' }}>{s.typ}</span>
                {s.rolle && <RolleBadge session={s} />}
                <span style={{ color: 'var(--text-2)' }}>{s.km !== null ? `${s.km} km` : '—'} · {s.dauer}</span>
              </div>
              <div style={{ fontWeight: 600, marginBottom: '2px' }}>{s.vorgabe}</div>
              <div style={{ color: 'var(--text-2)', lineHeight: 1.5, marginBottom: '2px' }}>{s.struktur}</div>
              {s.verpflegung?.text && (
                <div style={{ lineHeight: 1.5, marginBottom: '2px' }}>🍬 Verpflegung: {s.verpflegung.text}</div>
              )}
              <div style={{ color: 'var(--text-2)', fontSize: '11px', fontStyle: 'italic', lineHeight: 1.5 }}>
                💡 {s.hinweis}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
