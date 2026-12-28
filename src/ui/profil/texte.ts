// Inhalt: Kurzfassungen der Einstellungen (T-351), eine Zeile je Gruppe.
// Einstieg: KURZ (je Gruppen-Id), dauerText, tag.

import type { Werte } from '../../lib/appSettings'

/** 5700 → „1:35:00“, 245 → „4:05“. */
export function dauerText(sek: number): string {
  const h = Math.floor(sek / 3600), m = Math.floor(sek % 3600 / 60), s = String(sek % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

export const tag = (iso: unknown) => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)
  ? new Date(`${iso}T00:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

const zahl = (v: unknown, einheit = '') => typeof v === 'number' ? `${v.toLocaleString('de-DE')}${einheit && ` ${einheit}`}` : ''
const reihe = (...teile: unknown[]) => teile.filter(t => typeof t === 'string' && t).join(' · ') || 'Noch keine Angaben'
const zeit = (w: Werte, p: string) => {
  const [h, m, s] = ['h', 'm', 's'].map(t => w[p + t]).map(v => typeof v === 'number' ? v : 0)
  const sek = h * 3600 + m * 60 + s
  return sek ? dauerText(sek) : ''
}
const ziel = (w: Werte, p: string) => zeit(w, p) && `Ziel ${zeit(w, p)}`
const STUFE: Record<string, string> = { einsteiger: 'Einsteiger', mittel: 'Mittel', fortgeschritten: 'Fortgeschritten' }

export const KURZ: Record<string, (w: Werte) => string> = {
  hauptrennen: w => reihe(w.e2n, w.e2d !== w.e2n && w.e2d, tag(w.e2dt), ziel(w, 'e2')),
  vorbereitung: w => w.e1_enabled === true ? reihe(w.e1n, w.e1d !== w.e1n && w.e1d, tag(w.e1dt), ziel(w, 'e1')) : 'Ausgeschaltet',
  training: w => reihe(zahl(w.runs_per_week, 'Läufe'), Array.isArray(w.run_days) ? w.run_days.join(' ') : '', zahl(w.current_weekly_km, 'km je Woche'), STUFE[String(w.experience_level)],
    w.active_profile === 'tri_70_3' && 'Triathlon 70.3'),
  verpflegung: w => reihe(zahl(w.fuel_gel_g, 'g je Gel'), zahl(w.fuel_max_gh, 'g je Stunde höchstens')),
  athlet: w => reihe(zahl(w.age, 'Jahre'), zahl(w.weight, 'kg'), zahl(w.height, 'cm'), w.max_hr_input && `Maximalpuls ${w.max_hr_input}`,
    w.rest_hr && `Ruhepuls ${w.rest_hr}`),
  referenz: w => reihe(w.ref_dist_label, zeit(w, 'r'), tag(w.ref_date) || 'ohne Datum'),
  ftp: w => w.ftp_watts ? reihe(zahl(w.ftp_watts, 'Watt'), tag(w.ftp_test_date)) : 'Nicht gesetzt',
}
