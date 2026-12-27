// T-351: CSV-Export; Erwartungswerte aus coach_export.build_export_df (Desktop) mit denselben künstlichen Läufen.
import { describe, expect, it } from 'vitest'
import { exportDatei, trainingCsv } from './trainingExport'
import type { StravaActivity } from './strava'

const JETZT = new Date('2026-06-15T12:00:00Z')
const akt = (id: number, tag: string, extra: Partial<StravaActivity> = {}) => ({
  id, name: `Lauf ${id}`, type: 'Run', sport_type: 'Run', start_date: `${tag}T06:00:00Z`, start_date_local: `${tag}T08:00:00Z`,
  distance: 10000, moving_time: 3000, total_elevation_gain: 42.4, average_speed: 3.33, average_heartrate: 141.6, max_heartrate: 160, ...extra,
}) as StravaActivity
const zeilen = (csv: string) => csv.trimEnd().split('\n')

describe('trainingCsv', () => {
  it('schreibt die Spalten des Desktops', () => {
    const z = zeilen(trainingCsv([akt(1, '2026-06-01')], () => ({ text: 'gut', rating: 4 }), JETZT))
    expect(z[0]).toBe('Datum,Name,Typ,Distanz_km,Dauer_min,Pace_min_km,HR_avg,HR_max,Hoehenm,VDOT,Rating,Notiz')
    expect(z[1]).toBe('2026-06-01,Lauf 1,Run,10,50,5:00,142,160,42,40,4,gut')
  })

  it('nimmt nur Läufe der letzten 52 Wochen', () => {
    const csv = trainingCsv([akt(1, '2026-06-01'), akt(2, '2025-06-01'), akt(3, '2026-06-02', { type: 'Ride', sport_type: 'Ride' })], () => null, JETZT)
    expect(zeilen(csv)).toHaveLength(2)
  })

  it('lässt Fehlendes leer und maskiert Trennzeichen', () => {
    const z = trainingCsv([akt(1, '2026-06-01', { name: 'Berg, "steil"', distance: 0, average_heartrate: undefined, max_heartrate: undefined })],
      () => ({ text: 'a\nb', rating: 0 }), JETZT)
    expect(z.slice(z.indexOf('\n') + 1)).toBe('2026-06-01,"Berg, ""steil""",Run,0,50,,,,42,,,"a\nb"\n')
  })

  it('liefert ohne Läufe null', () => {
    expect(trainingCsv([], () => null, JETZT)).toBe('')
    expect(exportDatei(JETZT)).toBe('training_export_2026-06-15.csv')
  })
})
