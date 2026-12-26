// Inhalt: Abschnitt "Coach-Auswertung (letzte 14)" — Aktivitätskarten mit Zonen-Badge, Plan-Abweichung, Detail-Aufklappen; aus Analysis.tsx (T-299).
// Einstieg: CoachSection(props) rendert die Liste; ActivityCard = eine Karte (Plan-Zuordnung nur aus synced Plan, T-169).
// Regeln: kein eigener State — expandedId/noteVersion halten Analysis; Rechenlogik in lib/vdot + lib/plan.

import type { ReactNode } from 'react'
import type { SyncedThreshold } from '../../lib/strava'
import type { AppSettings } from '../../lib/storage'
import { loadNote } from '../../lib/storage'
import type { SyncedPlan, SyncData } from '../../lib/githubSync'
import { resolveNote } from '../../lib/notesSync'
import type { AnalysisData } from './useAnalysisData'
import { bewerteAktivitaet } from './bewertung'
import AktivitaetDetail from './AktivitaetDetail'

type Act = AnalysisData['recentActs'][number]

// T-346: die neue Ansicht zeigt das Detail nicht in der Karte, sondern in ihrem Detailfeld.
export type DetailRahmen = (kopf: { titel: string; unter?: string }, inhalt: ReactNode) => ReactNode

interface CardProps {
  act: Act
  actIdx: number
  isExpanded: boolean
  onToggleExpand: (id: number) => void
  syncedPlan: SyncedPlan | null
  tsb: number | undefined
  effectiveVdot: number
  settings: AppSettings
  syncedThreshold: SyncedThreshold | null | undefined
  syncedTestRuns: SyncData['testRuns']
  noteVersion: number
  onNoteSaved: () => void
  detailRahmen?: DetailRahmen
}

function ActivityCard({ act, actIdx, isExpanded, onToggleExpand, syncedPlan, tsb: tsbNow, effectiveVdot, settings, syncedThreshold, syncedTestRuns, noteVersion, onNoteSaved, detailRahmen }: CardProps) {

  const eingabe = { act, syncedPlan, mitAbweichung: actIdx < 7, tsb: tsbNow, effectiveVdot, settings, syncedThreshold }
  const { analysis, zoneBadgeColor, zoneBadgeLabel, deviation } = bewerteAktivitaet(eingabe)

  const dateStr = act.date.toLocaleDateString('de-AT', { day: '2-digit', month: 'short' })
  const actIcon = act.isTrail ? '🏔️' : act.actType === 'run' ? '🏃' : act.actType === 'ride' ? '🚴' : '🥾'

  const BADGE_LABELS: Record<string, string> = {
    plangemäß: '📋 plangemäß',
    mehr:      '↗️ mehr',
    weniger:   '↘️ weniger',
    ruhetag:   '💤 Ruhetag trainiert',
    'statt-rolle': '🔁 Lauf statt Rolle',
    frei:      '',  // no plan — don't show badge
  }

  const detail = () => <AktivitaetDetail {...eingabe} syncedTestRuns={syncedTestRuns} onNoteSaved={onNoteSaved} />

  // T-156: merge local + synced note; noteVersion ensures re-render after save
  const hasNote = noteVersion >= 0 && resolveNote(loadNote(act.id), syncedPlan?.notes?.[String(act.id)] ?? null) !== null
  return (
    <div className="activity-card">
      <div
        className="activity-header"
        onClick={() => onToggleExpand(act.id)}
        {...(detailRahmen && {
          role: 'button', tabIndex: 0, 'aria-expanded': isExpanded,
          onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleExpand(act.id) } },
        })}
      >
        <span style={{ fontSize: '16px' }}>{actIcon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '160px' }}>
              {act.name}
            </span>
            {deviation && deviation.badge !== 'frei' && (
              <span style={{
                fontSize: '10px',
                padding: '1px 5px',
                borderRadius: '8px',
                background: `${deviation.badgeColor}22`,
                color: deviation.badgeColor,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                fontWeight: 600,
              }}>
                {BADGE_LABELS[deviation.badge]}
              </span>
            )}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-2)' }}>
            {dateStr} ·{' '}
            {act.actType === 'ride'
              ? `${act.durationSec > 0 ? Math.round(act.durationSec / 60) : 0} min`
              : `${act.distanceKm} km`}
            {act.avgHr ? ` · ♡ ${Math.round(act.avgHr)}` : ''}
          </div>
        </div>
        <div
          style={{
            fontSize: '11px',
            fontWeight: 700,
            padding: '3px 8px',
            borderRadius: '12px',
            background: `${zoneBadgeColor}22`,
            color: zoneBadgeColor,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {zoneBadgeLabel}
        </div>
        {hasNote && (
          <span style={{ fontSize: '12px', marginLeft: '2px', flexShrink: 0 }} title="Notiz vorhanden">📝</span>
        )}
        <span style={{ fontSize: '10px', color: 'var(--text-2)', marginLeft: '4px' }}>
          {isExpanded ? '▲' : '▼'}
        </span>
      </div>

      {isExpanded && analysis && (detailRahmen
        ? detailRahmen({ titel: act.name, unter: dateStr }, detail())
        : <div className="activity-detail">{detail()}</div>)}
    </div>
  )
}

export function CoachSection({ recentActs, syncLoading, syncedPlan, tsbData, expandedId, onToggleExpand, effectiveVdot, settings, syncedThreshold, syncedTestRuns, noteVersion, onNoteSaved, detailRahmen }: {
  recentActs: AnalysisData['recentActs']
  syncLoading: boolean
  syncedPlan: SyncedPlan | null
  tsbData: AnalysisData['tsbData']
  expandedId: number | null
  onToggleExpand: (id: number) => void
  effectiveVdot: number
  settings: AppSettings
  syncedThreshold: SyncedThreshold | null | undefined
  syncedTestRuns: SyncData['testRuns']
  noteVersion: number
  onNoteSaved: () => void
  detailRahmen?: DetailRahmen
}) {
  return (
    <>
      <div className="section-title">Coach-Auswertung (letzte 14)</div>
      {!syncLoading && !syncedPlan && (
        <div className="activity-card" style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }}>
          Plan wird am Desktop berechnet — einmal Desktop-App öffnen um Plan-Abweichungen zu sehen.
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {recentActs.length === 0 && (
          <div style={{ fontSize: '13px', color: 'var(--text-2)', padding: '12px 0' }}>
            Keine Aktivitäten vorhanden.
          </div>
        )}
        {recentActs.map((act, actIdx) => (
          <ActivityCard
            key={act.id}
            act={act}
            actIdx={actIdx}
            isExpanded={expandedId === act.id}
            onToggleExpand={onToggleExpand}
            syncedPlan={syncedPlan}
            tsb={tsbData?.tsb}
            effectiveVdot={effectiveVdot}
            settings={settings}
            syncedThreshold={syncedThreshold}
            syncedTestRuns={syncedTestRuns}
            noteVersion={noteVersion}
            onNoteSaved={onNoteSaved}
            detailRahmen={detailRahmen}
          />
        ))}
      </div>
    </>
  )
}
