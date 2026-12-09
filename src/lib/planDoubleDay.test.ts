// T-328: Doppeltag-Helfer (mehrere Einheiten je Tag, Rolle nie als Lauf bewerten).
// Fixture = echter Desktop-Payload-Auszug mit PAYLOAD_DOUBLE_DAY_ENABLED=True.
import { describe, it, expect } from 'vitest'
import fixture from './__fixtures__/t328_double_day.json'
import {
  syncedSessionsForTag, syncedSessionForTag, isRolleSession, rolleBadgeLabel, rolleVorgabeText, sessionKey,
} from './plan'
import type { SyncedPlanWeek, SyncedPlanSession } from './plan'

const weeks = fixture.weeks as unknown as SyncedPlanWeek[]
const doubleWeek = weeks.find(w => w.week_start === '2027-01-04')!
const rollOnlyWeek = weeks.find(w => w.week_start === '2027-01-11')!

describe('syncedSessionsForTag', () => {
  it('liefert beide Einheiten des Doppeltags, Lauf zuerst', () => {
    const list = syncedSessionsForTag(doubleWeek, 'Do')
    expect(list.map(s => s.typ)).toEqual(['Regeneration', 'Aerob'])
    expect(isRolleSession(list[0])).toBe(false)
    expect(isRolleSession(list[1])).toBe(true)
  })
  it('stellt den Lauf auch dann voran, wenn die Rolle im Payload zuerst steht', () => {
    const rev: SyncedPlanWeek = { ...doubleWeek, sessions: [...doubleWeek.sessions].reverse() }
    expect(syncedSessionsForTag(rev, 'Do').map(s => isRolleSession(s))).toEqual([false, true])
  })
  it('Ruhetag = leere Liste; alter Payload (eine Einheit je Tag) = Liste mit einem Eintrag', () => {
    expect(syncedSessionsForTag(doubleWeek, 'Sa')).toEqual([])
    expect(syncedSessionsForTag(doubleWeek, 'Mo')).toHaveLength(1)
  })
})

describe('syncedSessionForTag — Rolle nie als Lauf bewerten', () => {
  it('Doppeltag: Lauf-Einheit', () => {
    expect(syncedSessionForTag(doubleWeek, 'Do')!.typ).toBe('Regeneration')
    expect(syncedSessionForTag(doubleWeek, 'Do', 'run')!.typ).toBe('Regeneration')
  })
  it('Rolle-only-Tag + Lauf-Aktivität → null (kein Lauf geplant)', () => {
    expect(syncedSessionForTag(rollOnlyWeek, 'Fr', 'run')).toBeNull()
  })
  it('Rolle-only-Tag + Rad-Aktivität → Rolleneinheit; Doppeltag + Rad → Rolle', () => {
    expect(isRolleSession(syncedSessionForTag(rollOnlyWeek, 'Fr', 'ride')!)).toBe(true)
    expect(isRolleSession(syncedSessionForTag(doubleWeek, 'Do', 'ride')!)).toBe(true)
  })
  it('ohne actType (Altaufrufer): erste Lauf-Einheit, sonst erste Einheit', () => {
    expect(syncedSessionForTag(doubleWeek, 'Do')!.typ).toBe('Regeneration')
    expect(syncedSessionForTag(rollOnlyWeek, 'Fr')!.typ).toBe('Aerob')
    expect(syncedSessionForTag(doubleWeek, 'Sa')).toBeNull()
  })
})

describe('Rollen-Anzeige', () => {
  it('Badge-Label und Vorgabe aus rolle (HF, Watt, Gefühl)', () => {
    const kurz = syncedSessionsForTag(doubleWeek, 'Do')[1]
    expect(rolleBadgeLabel(kurz.rolle!)).toContain('Rolle')
    expect(rolleVorgabeText(kurz.rolle!)).toBe('HF 129–146 bpm · 30–45 min')
    expect(rolleVorgabeText({ art: 'lang', dauer_min: [60, 90], hf: null, watt: [200, 230], ftp_test: false }))
      .toBe('200–230 W · 60–90 min')
    expect(rolleVorgabeText({ art: 'lang', dauer_min: [60, 90], hf: null, watt: null, ftp_test: true }))
      .toBe('nach Gefühl · 60–90 min')
  })
})

describe('sessionKey — eindeutig auch bei gleichem tag', () => {
  it('Schlüssel aller Sessions einer Woche sind verschieden', () => {
    for (const w of weeks) {
      const keys = w.sessions.map((s: SyncedPlanSession, i: number) => sessionKey(s, i))
      expect(new Set(keys).size).toBe(keys.length)
    }
  })
})
