// Inhalt: CSV der Läufe der letzten 52 Wochen (T-351), Spalten wie coach_export.build_export_df (Desktop).
// Einstieg: trainingCsv (leer ohne Läufe), exportDatei.

import { isRunType, localISODate, parseStravaLocal, type StravaActivity } from './strava'
import { vdotFromRace } from './vdot'

const SPALTEN = ['Datum', 'Name', 'Typ', 'Distanz_km', 'Dauer_min', 'Pace_min_km', 'HR_avg', 'HR_max', 'Hoehenm', 'VDOT', 'Rating', 'Notiz']
const WOCHEN = 52

const rund = (v: number, stellen: number) => Number(v.toFixed(stellen))
const zelle = (v: string | number) => {
  const s = String(v)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function zeile(a: StravaActivity, notiz: { text: string; rating: number } | null) {
  const km = rund((a.distance || 0) / 1000, 2)
  const min = rund((a.moving_time || 0) / 60, 1)
  const pace = km > 0 && min > 0 ? Math.floor(a.moving_time / (a.distance / 1000)) : 0
  const vdot = km >= 1 && min > 0 ? vdotFromRace(km * 1000, min * 60) : 0
  return [
    localISODate(parseStravaLocal(a)), a.name ?? '', a.type || a.sport_type || '', km, min,
    pace ? `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')}` : '',
    a.average_heartrate ? rund(a.average_heartrate, 0) : '', a.max_heartrate ? rund(a.max_heartrate, 0) : '',
    rund(a.total_elevation_gain || 0, 0), vdot > 15 && vdot < 90 ? rund(vdot, 1) : '', notiz?.rating || '', notiz?.text ?? '',
  ]
}

export function trainingCsv(
  acts: StravaActivity[], notiz: (id: number) => { text: string; rating: number } | null, jetzt = new Date(),
): string {
  const ab = jetzt.getTime() - WOCHEN * 7 * 86_400_000
  const laeufe = acts.filter(a => isRunType(a) && parseStravaLocal(a).getTime() >= ab)
    .sort((a, b) => parseStravaLocal(b).getTime() - parseStravaLocal(a).getTime())
  if (!laeufe.length) return ''
  return [SPALTEN, ...laeufe.map(a => zeile(a, notiz(a.id)))].map(z => z.map(zelle).join(',') + '\n').join('')
}

export const exportDatei = (jetzt = new Date()) => `training_export_${localISODate(jetzt)}.csv`
