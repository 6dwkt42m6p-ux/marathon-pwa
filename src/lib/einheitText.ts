// Inhalt: Anzeigetexte und Ablaufgrafik einer Plan-Einheit (T-347). Rechnet nichts am Plan.
// Einstieg: einheitTitel, einheitMass, klartext, schritte, ablaufSegmente.
// Regeln: pure Funktionen; Plan-Texte werden nur lesbar gemacht (Kürzel ausgeschrieben, Zeichen entfernt).

import { rolleBadgeLabel } from './plan'
import type { SyncedPlanSession } from './githubSync'

export const zahl = (x: number) => (Math.round(x * 10) / 10).toLocaleString('de-DE')

const ohneZeichen = (t: string) => t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{2B50}]/gu, '').replace(/\s{2,}/g, ' ').trim()

export function klartext(text: string = ''): string {
  return ohneZeichen(text)
    .replace(/(\d:\d{2})\+ \/km/g, '$1 /km oder langsamer')
    .replace(/^\s*@\s*/, '')
    .replace(/\s*@\s*/g, ' in ')
    .replace(/Z(\d)\s?[–-]\s?Z(\d)/g, 'Pulszone $1–$2')
    .replace(/\bZ([1-5])\b/g, 'Pulszone $1')
    .replace(/\bT-Pace\b/g, 'Schwellentempo')
    .replace(/\bI-Pace\b/g, 'Intervalltempo')
    .replace(/\bMP\b/g, 'Marathontempo')
    .replace(/\bDL\b/g, 'Dauerlauf')
    .replace(/\bEasy\b/g, 'locker')
    .replace(/(\d)×(\d+)\s?m\b/g, '$1 × $2 m')
    .replace(/(\d)\.(\d+) km\b/g, '$1,$2 km')
    .trim()
}

export function schritte(s: SyncedPlanSession): string[] {
  return (s.struktur ?? '').split('→').map(klartext).filter(Boolean).map(t => t[0].toUpperCase() + t.slice(1))
}

export function einheitTitel(s: SyncedPlanSession): string {
  const d = s.struktur_daten
  if (s.rolle) return ohneZeichen(rolleBadgeLabel(s.rolle))
  if (d?.kind === 'intervals' && d.rep_m) return `${d.reps} × ${d.rep_m} m`
  if (d?.kind === 'tempo' && d.rep_sec) return `${d.reps > 1 ? `${d.reps} × ` : ''}${Math.round(d.rep_sec / 60)} min Schwelle`
  if (d?.kind === 'strides') return 'Locker mit Strides'
  if (d?.kind === 'longrun_ff') return 'Langer Lauf mit Marathontempo'
  if (d?.kind === 'test') return d.rep_m ? `Testlauf ${zahl(d.rep_m / 1000)} km` : 'Testlauf'
  const typ = ohneZeichen(s.typ)
  if (typ === 'Aerob') return 'Rad locker'
  if (typ === 'Easy') return 'Locker'
  if (typ === 'Speed') return 'Locker mit Strides'
  // Der Plan liefert keinen Namen: ab 90 min (wie die Verpflegung) heißt der Ausdauerlauf „Langer Lauf“.
  if (typ === 'Ausdauer') return parseInt(s.dauer ?? '', 10) >= 90 ? 'Langer Lauf' : 'Ausdauerlauf'
  if (typ === 'Ausdauer (aktiv)') return 'Bergtour oder Trekking'
  if (typ === 'Qualität') return 'Tempoeinheit'
  if (typ === 'Wettkampf') return 'Rennen'
  if (typ === 'Pre-Race') return 'Einlaufen'
  return typ
}

/** Große Zahl: Strecke, sonst Dauer. */
export function einheitMass(s: SyncedPlanSession): string {
  return s.km !== null ? `${zahl(s.km)} km` : s.dauer
}

export interface Segment { g: number; zone: 1 | 2 | 3 | 4 | 5 }

function grundZone(s: SyncedPlanSession): Segment['zone'] {
  if (/Regeneration/.test(s.typ)) return 1
  if (/Qualität|Test/.test(s.typ)) return 4
  if (/Wettkampf/.test(s.typ)) return 3
  return 2
}

/** Blöcke der Ablaufgrafik; g = ungefährer Anteil in km (nur fürs Bild). */
export function ablaufSegmente(s: SyncedPlanSession): Segment[] {
  const d = s.struktur_daten
  const km = s.km ?? 0
  const block = (g: number, zone: Segment['zone']): Segment[] => g > 0 ? [{ g, zone }] : []
  if (!d) return [{ g: km || 1, zone: grundZone(s) }]
  const wiederholt = (arbeit: number, pause: number, zone: Segment['zone'], schlussPause = false): Segment[] =>
    Array.from({ length: d.reps }, (_, i) => [
      { g: arbeit, zone },
      ...(i < d.reps - 1 || schlussPause ? [{ g: pause, zone: 1 as const }] : []),
    ]).flat()
  if (d.kind === 'strides') {
    const strides = d.reps * 0.2
    return [...block(Math.max(km - strides, strides), 2), ...wiederholt(0.1, 0.1, 5, true)]
  }
  if (d.kind === 'longrun_ff') {
    const mp = (d.rep_m ?? 0) / 1000
    return [...block(Math.max(km - mp, 0), 2), ...block(mp, 3)]
  }
  const arbeit = d.rep_m ? d.rep_m / 1000 : (d.rep_sec ?? 0) / Math.max(d.target_pace_sec, 1)
  const zone = d.kind === 'test' ? 5 : d.zone === 'T' ? 4 : d.zone === 'M' ? 3 : 5
  return [...block(d.wu_km, 2), ...wiederholt(arbeit || 1, 0.3, zone), ...block(d.cd_km, 2)]
}
