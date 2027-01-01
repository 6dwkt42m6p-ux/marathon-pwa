// Inhalt: Datums- und Werteformate der neuen Ansicht.

import { zahl } from '../../lib/einheitText'
import type { Eintrag } from '../../lib/planAnsicht'
import type { ActivitySummary } from '../../lib/strava'

export const datum = (d: Date, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => d.toLocaleDateString('de-DE', o)
const sonntag = (montag: string) => {
  const d = new Date(`${montag}T00:00:00`)
  d.setDate(d.getDate() + 6)
  return d
}
export const vonBis = (montag: string) => `${datum(new Date(`${montag}T00:00:00`))} – ${datum(sonntag(montag))}`
/** Mit Jahr des Sonntags, auch über den Jahreswechsel (T-364). */
export const vonBisJahr = (montag: string) => `${vonBis(montag)} ${sonntag(montag).getFullYear()}`

export const dauer = (sek: number) => {
  const min = Math.round(sek / 60)
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`
}

export const istWert = (a: ActivitySummary) => a.actType === 'ride' ? dauer(a.durationSec) : `${zahl(a.distanceKm)} km`

export const istZusatz = (a: ActivitySummary) => [
  a.actType === 'run' && a.paceSec > 0 ? `${a.paceFmt} /km` : `${a.elevationM} Höhenmeter`,
  a.avgHr ? `Puls ${Math.round(a.avgHr)}` : '',
].filter(Boolean).join(' · ')

export const SPORT = { run: 'Lauf', ride: 'Radfahrt', hike: 'Wanderung' } as const

export const STATUS_TEXT: Record<Eintrag['status'], string> = {
  erledigt: 'Erledigt', zusaetzlich: 'Zusätzlich', ausgefallen: 'Ausgefallen', optional: 'Optional, nicht gelaufen', offen: 'Keine Daten', heute: 'Heute', geplant: 'Geplant',
}
