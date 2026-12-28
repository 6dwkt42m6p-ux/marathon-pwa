// Inhalt: Felder der Einstellungen (T-351) als Daten, dazu Entwurf und Prüfung ohne React.
// Einstieg: GRUPPEN (Schlüssel des Profils), LEISTUNG (Rennergebnis, Schwelle, Schwimmtest), entwurfAus, pruefe, schluessel.
// Regeln: Schlüssel und Vertrag stehen in settings_sync.py (Desktop); Bereiche kommen von dort (`limits`).
//   Die Prüfung hier hilft beim Tippen, verbindlich ist die am Mac.

import type { Grenzen, Werte } from '../../lib/appSettings'
import { dauerText } from './texte'

export interface Feld {
  /** Bei Zeiten der Wortstamm: Entwurf und Werte liegen unter key+h/m/s, mit `gesamt` ein Wert in Sekunden unter key. */
  key: string
  text: string
  art: 'zahl' | 'schalter' | 'wahl' | 'datum' | 'text' | 'zeit' | 'tage'
  einheit?: string
  schritt?: number
  optionen?: readonly (readonly [string, string])[]
  leer?: boolean                       // darf fehlen
  datum?: 'kommend' | 'vergangen'
  gesamt?: boolean
  ohneStunden?: boolean
  bereich?: [number, number]
  hilfe?: string
  wenn?: string                        // nur sichtbar, wenn dieser Schalter an ist
}
export interface Gruppe { id: string; titel: string; felder: Feld[] }
export type Entwurf = Record<string, string | boolean>
export interface Pruefung { changes: Werte; alle: Werte; fehler: Record<string, string> }

const gleich = (...w: string[]) => w.map(x => [x, x] as const)
const DISTANZEN = gleich('5 km', '10 km', 'Halbmarathon', 'Marathon')
export const TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const
const TEILE = ['h', 'm', 's'] as const

const rennen = (e: 'e1' | 'e2', wenn?: string): Feld[] => [
  { key: `${e}n`, text: 'Name', art: 'text', wenn },
  { key: `${e}d`, text: 'Distanz', art: 'wahl', optionen: DISTANZEN, wenn },
  { key: `${e}dt`, text: 'Datum', art: 'datum', datum: 'kommend', wenn },
  { key: e, text: 'Zielzeit', art: 'zeit', wenn },
]

export const GRUPPEN: Gruppe[] = [
  { id: 'hauptrennen', titel: 'Hauptrennen', felder: rennen('e2') },
  { id: 'vorbereitung', titel: 'Vorbereitungsrennen', felder: [
    { key: 'e1_enabled', text: 'Vorbereitungsrennen einplanen', art: 'schalter' },
    ...rennen('e1', 'e1_enabled'),
    { key: 'plan_event', text: 'Der Plan richtet sich nach', art: 'wahl', leer: true, wenn: 'e1_enabled',
      optionen: [['e2', 'Hauptrennen'], ['e1', 'Vorbereitungsrennen']] },
  ] },
  { id: 'training', titel: 'Umfang und Ziel', felder: [
    { key: 'runs_per_week', text: 'Läufe pro Woche', art: 'zahl' },
    { key: 'run_days', text: 'Lauftage', art: 'tage',
      hilfe: 'An diesen Tagen kann der Plan Läufe ansetzen. Der lange Lauf liegt am Sonntag, sonst am Samstag. Begonnene Wochen ändern sich nicht.' },
    { key: 'current_weekly_km', text: 'Aktuelle Wochenkilometer', art: 'zahl', einheit: 'km', schritt: 5 },
    { key: 'experience_level', text: 'Erfahrung', art: 'wahl',
      optionen: [['einsteiger', 'Einsteiger'], ['mittel', 'Mittel'], ['fortgeschritten', 'Fortgeschritten']] },
    { key: 'active_profile', text: 'Ziel', art: 'wahl', optionen: [['marathon', 'Marathon'], ['tri_70_3', 'Triathlon 70.3']] },
  ] },
  { id: 'verpflegung', titel: 'Verpflegung', felder: [
    { key: 'fuel_gel_g', text: 'Kohlenhydrate je Gel', art: 'zahl', einheit: 'g' },
    { key: 'fuel_max_gh', text: 'Obergrenze je Stunde', art: 'zahl', einheit: 'g', schritt: 5,
      hilfe: 'Die Vorgabe steigt bis sechs Wochen vor dem Hauptrennen auf diesen Wert.' },
  ] },
  { id: 'athlet', titel: 'Körperdaten', felder: [
    { key: 'age', text: 'Alter', art: 'zahl', einheit: 'Jahre' },
    { key: 'weight', text: 'Gewicht', art: 'zahl', einheit: 'kg', schritt: 0.5 },
    { key: 'height', text: 'Größe', art: 'zahl', einheit: 'cm' },
    { key: 'max_hr_input', text: 'Maximalpuls', art: 'zahl' },
    { key: 'rest_hr', text: 'Ruhepuls', art: 'zahl', hilfe: 'Morgens vor dem Aufstehen messen.' },
    { key: 'hr_note', text: 'Puls nur am Handgelenk gemessen', art: 'schalter' },
  ] },
  { id: 'referenz', titel: 'Referenzleistung', felder: [
    { key: 'ref_dist_label', text: 'Distanz', art: 'wahl', optionen: DISTANZEN },
    { key: 'r', text: 'Zeit', art: 'zeit' },
    { key: 'ref_date', text: 'Datum', art: 'datum', datum: 'vergangen', leer: true, hilfe: 'Ohne Datum gilt die Leistung als veraltet.' },
  ] },
  { id: 'ftp', titel: 'Radleistung (FTP)', felder: [
    { key: 'ftp_watts', text: 'FTP', art: 'zahl', einheit: 'Watt', hilfe: '20-Minuten-Test mal 0,95. Mit 0 zählen Puls und Tempo.' },
    { key: 'ftp_test_date', text: 'Datum des Tests', art: 'datum', datum: 'vergangen', leer: true },
  ] },
]

export const LEISTUNG = {
  rennergebnis: [
    { key: 'dist', text: 'Distanz', art: 'wahl', optionen: [...gleich('1 km', '3 km'), ...DISTANZEN] },
    { key: 'time_sec', text: 'Zeit', art: 'zeit', gesamt: true, bereich: [120, 43200] },
    { key: 'date', text: 'Datum', art: 'datum', datum: 'vergangen', leer: true },
  ] as Feld[],
  schwelle: [
    { key: 'lthr', text: 'Schwellenpuls', art: 'zahl' },
    { key: 'threshold_pace_sec', text: 'Schwellentempo je Kilometer', art: 'zeit', gesamt: true, ohneStunden: true },
  ] as Feld[],
  schwimmtest: [
    { key: 'date', text: 'Datum des Tests', art: 'datum', datum: 'vergangen' },
    { key: 't400_sec', text: 'Zeit über 400 m', art: 'zeit', gesamt: true, ohneStunden: true },
    { key: 't200_sec', text: 'Zeit über 200 m', art: 'zeit', gesamt: true, ohneStunden: true },
  ] as Feld[],
}

/** Schlüssel in `profile.values`, die eine Feldliste betrifft. */
export const schluessel = (felder: Feld[]) =>
  felder.flatMap(f => f.art === 'zeit' && !f.gesamt ? TEILE.map(t => f.key + t) : [f.key])

const alsText = (v: unknown) => v === null || v === undefined ? '' : String(v).replace('.', ',')

export function entwurfAus(felder: Feld[], werte: Werte): Entwurf {
  const out: Entwurf = {}
  for (const f of felder) {
    const v = werte[f.key]
    if (f.art === 'schalter') out[f.key] = v === true
    else if (f.art === 'tage') { if (Array.isArray(v)) out[f.key] = TAGE.filter(t => v.includes(t)).join(',') }
    else if (f.art === 'zeit') {
      const teile = f.gesamt
        ? typeof v === 'number' ? { h: Math.floor(v / 3600), m: Math.floor(v % 3600 / 60), s: v % 60 } : { h: null, m: null, s: null }
        : { h: werte[`${f.key}h`], m: werte[`${f.key}m`], s: werte[`${f.key}s`] }
      for (const t of TEILE) out[f.key + t] = alsText(teile[t])
    } else out[f.key] = f.art === 'zahl' ? alsText(v) : typeof v === 'string' ? v : ''
  }
  return out
}

/** Lauftage fehlen, solange der Mac noch den Stand vor T-361 hat; er würde sie ablehnen. */
export const sichtbar = (f: Feld, e: Entwurf) => (!f.wenn || e[f.wenn] === true) && (f.art !== 'tage' || e[f.key] !== undefined)

const zahlAus = (roh: string) => /^\d+([.,]\d+)?$/.test(roh.trim()) ? Number(roh.trim().replace(',', '.')) : NaN

/** Neue Werte eines Felds oder ein Fehlertext. */
function lies(f: Feld, e: Entwurf, grenzen: Grenzen, heute: string): Werte | string {
  const roh = e[f.key]
  if (f.art === 'schalter') return { [f.key]: roh === true }
  if (f.art === 'tage') {
    const tage = (roh as string).split(',').filter(Boolean), laeufe = Math.min(Number(e.runs_per_week) || 1, 7)
    return tage.length >= laeufe ? { [f.key]: tage } : `Bitte mindestens ${laeufe} ${laeufe === 1 ? 'Tag' : 'Tage'} wählen, so viele wie Läufe pro Woche.`
  }
  const bereich = f.bereich ?? grenzen[f.key]
  if (f.art === 'zeit') {
    const [h, m, s] = TEILE.map(t => (e[f.key + t] as string).trim() === '' ? 0 : zahlAus(e[f.key + t] as string))
    if (![h, m, s].every(Number.isInteger)) return 'Bitte ganze Zahlen angeben.'
    if (m > 59 || s > 59) return 'Minuten und Sekunden gehen von 0 bis 59.'
    const sek = h * 3600 + m * 60 + s
    if (!sek) return 'Bitte eine Zeit angeben.'
    if (f.gesamt) return bereich && (sek < bereich[0] || sek > bereich[1]) ? `Erlaubt sind ${dauerText(bereich[0])} bis ${dauerText(bereich[1])}.` : { [f.key]: sek }
    const hb = grenzen[`${f.key}h`]
    if (hb && h > hb[1]) return `Möglich sind höchstens ${hb[1]} Stunden.`
    return { [`${f.key}h`]: h, [`${f.key}m`]: m, [`${f.key}s`]: s }
  }
  const text = (roh as string).trim()
  if (f.art === 'text') return text.length >= 1 && text.length <= 60 ? { [f.key]: text } : 'Bitte 1 bis 60 Zeichen angeben.'
  if (f.art === 'zahl') {
    const v = zahlAus(text), schritt = f.schritt ?? 1
    if (Number.isNaN(v)) return 'Bitte eine Zahl angeben.'
    if (bereich && (v < bereich[0] || v > bereich[1])) return `Erlaubt sind ${bereich[0]} bis ${bereich[1]}.`
    if (v % schritt) return schritt === 1 ? 'Nur ganze Zahlen.' : `Nur in Schritten von ${alsText(schritt)}.`
    return { [f.key]: v }
  }
  if (!text) return f.leer ? { [f.key]: null } : f.art === 'datum' ? 'Bitte ein Datum angeben.' : 'Bitte auswählen.'
  if (f.datum === 'kommend' && text < heute) return 'Das Datum darf nicht in der Vergangenheit liegen.'
  if (f.datum === 'vergangen' && text > heute) return 'Das Datum darf nicht in der Zukunft liegen.'
  return { [f.key]: text }
}

/** changes: nur Geändertes; alle: jeder sichtbare Wert. Unveränderte, ausgefüllte Felder werden nicht bemängelt. */
export function pruefe(felder: Feld[], entwurf: Entwurf, werte: Werte, grenzen: Grenzen, heute: string): Pruefung {
  const out: Pruefung = { changes: {}, alle: {}, fehler: {} }
  const vorher = entwurfAus(felder, werte)
  for (const f of felder.filter(x => sichtbar(x, entwurf))) {
    const teile = f.art === 'zeit' ? TEILE.map(t => f.key + t) : [f.key]
    const neu = lies(f, entwurf, grenzen, heute)
    const unberuehrt = teile.every(k => entwurf[k] === vorher[k]) && teile.some(k => entwurf[k] !== '')
      && (f.art !== 'tage' || entwurf.runs_per_week === vorher.runs_per_week)
    if (typeof neu === 'string') {
      if (unberuehrt) for (const k of schluessel([f])) out.alle[k] = werte[k]
      else out.fehler[f.key] = neu
      continue
    }
    for (const [k, v] of Object.entries(neu)) {
      out.alle[k] = v
      if (f.art === 'tage' ? entwurf[k] !== vorher[k] : v !== (werte[k] ?? (f.art === 'schalter' ? false : null))) out.changes[k] = v
    }
  }
  return out
}
