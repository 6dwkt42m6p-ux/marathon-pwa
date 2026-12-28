// T-351: Felder der Einstellungen — Entwurf, Prüfung, nur Geändertes wird gesendet. Werte künstlich.
import { describe, expect, it } from 'vitest'
import { entwurfAus, GRUPPEN, LEISTUNG, pruefe, schluessel, type Gruppe } from './felder'

const HEUTE = '2026-03-10'
const G = (id: string) => GRUPPEN.find(g => g.id === id) as Gruppe
const GRENZEN = { weight: [40, 150], age: [10, 80], current_weekly_km: [20, 120], lthr: [100, 220], threshold_pace_sec: [120, 720] } as Record<string, [number, number]>
const E2 = { e2n: 'Stadtlauf', e2d: '10 km', e2dt: '2026-09-20', e2h: 0, e2m: 45, e2s: 0 }
const E1 = { e1_enabled: false, e1n: null, e1d: null, e1dt: null, e1h: null, e1m: null, e1s: null, plan_event: 'e2' }
const teste = (id: string, werte: Record<string, unknown>, aend: Record<string, string | boolean>) =>
  pruefe(G(id).felder, { ...entwurfAus(G(id).felder, werte), ...aend }, werte, GRENZEN, HEUTE)

describe('Einstellungsfelder', () => {
  it('decken jeden Schlüssel der Seitenleiste ab', () => {
    const erwartet = ['active_profile', 'age', 'current_weekly_km', 'e1_enabled', 'e1d', 'e1dt', 'e1h', 'e1m', 'e1n', 'e1s', 'e2d', 'e2dt', 'e2h',
      'e2m', 'e2n', 'e2s', 'experience_level', 'ftp_test_date', 'ftp_watts', 'fuel_gel_g', 'fuel_max_gh', 'height', 'hr_note', 'max_hr_input',
      'plan_event', 'ref_date', 'ref_dist_label', 'rest_hr', 'rh', 'rm', 'rs', 'run_days', 'runs_per_week', 'weight']
    expect(GRUPPEN.flatMap(g => schluessel(g.felder)).sort()).toEqual(erwartet)
  })

  it('senden nichts ohne Änderung', () => {
    expect(teste('hauptrennen', E2, {})).toMatchObject({ changes: {}, fehler: {} })
  })

  it('senden nur Geändertes und verstehen das Komma', () => {
    const w = { age: 30, weight: 70, height: 180, max_hr_input: 190, rest_hr: 50, hr_note: false }
    expect(teste('athlet', w, { weight: '71,5', hr_note: true }).changes).toEqual({ weight: 71.5, hr_note: true })
  })

  it('nennen Bereich und Schritt', () => {
    const w = { age: 30, weight: 70, height: 180, max_hr_input: 190, rest_hr: 50, hr_note: false }
    expect(teste('athlet', w, { weight: '200' }).fehler.weight).toBe('Erlaubt sind 40 bis 150.')
    expect(teste('athlet', w, { weight: '70,3' }).fehler.weight).toBe('Nur in Schritten von 0,5.')
    expect(teste('athlet', w, { age: '30,5' }).fehler.age).toBe('Nur ganze Zahlen.')
    expect(teste('athlet', w, { age: '' }).fehler.age).toBe('Bitte eine Zahl angeben.')
    expect(teste('athlet', w, { age: 'x' }).fehler.age).toBe('Bitte eine Zahl angeben.')
  })

  it('prüfen Datum und Zeit', () => {
    expect(teste('hauptrennen', E2, { e2dt: '2026-03-09' }).fehler.e2dt).toBe('Das Datum darf nicht in der Vergangenheit liegen.')
    expect(teste('hauptrennen', E2, { e2m: '0' }).fehler.e2).toBe('Bitte eine Zeit angeben.')
    expect(teste('hauptrennen', E2, { e2s: '75' }).fehler.e2).toBe('Minuten und Sekunden gehen von 0 bis 59.')
    expect(teste('hauptrennen', E2, { e2m: '44', e2s: '' }).changes).toEqual({ e2m: 44 })
    expect(teste('hauptrennen', E2, { e2n: '  ' }).fehler.e2n).toBe('Bitte 1 bis 60 Zeichen angeben.')
    expect(teste('ftp', { ftp_watts: 200, ftp_test_date: '2026-01-01' }, { ftp_test_date: '' }).changes).toEqual({ ftp_test_date: null })
    expect(teste('ftp', { ftp_watts: 200, ftp_test_date: null }, { ftp_test_date: '2026-03-11' }).fehler.ftp_test_date).toBe('Das Datum darf nicht in der Zukunft liegen.')
  })

  it('Lauftage: Liste in Wochenreihenfolge, mindestens so viele wie Läufe', () => {
    const w = { runs_per_week: 5, run_days: ['Di', 'Mi', 'Fr', 'Sa', 'So'], current_weekly_km: 50, experience_level: 'mittel', active_profile: 'marathon' }
    const GRUND = 'Bitte mindestens 5 Tage wählen, so viele wie Läufe pro Woche.'
    expect(teste('training', w, {})).toMatchObject({ changes: {}, fehler: {} })
    expect(teste('training', w, { run_days: 'Mo,Di,Mi,Fr,So' }).changes).toEqual({ run_days: ['Mo', 'Di', 'Mi', 'Fr', 'So'] })
    expect(teste('training', w, { run_days: 'Di,Mi' }).fehler.run_days).toBe(GRUND)
    expect(teste('training', w, { runs_per_week: '6' }).fehler.run_days).toContain('mindestens 6 Tage')
    // schon zu wenige Tage gespeichert: andere Felder lassen sich trotzdem ändern
    expect(teste('training', { ...w, runs_per_week: 6 }, { current_weekly_km: '55' })).toMatchObject({ changes: { current_weekly_km: 55 }, fehler: {} })
  })

  it('Lauftage fehlen, solange der Mac sie nicht kennt', () => {
    const w = { runs_per_week: 5, current_weekly_km: 50, experience_level: 'mittel', active_profile: 'marathon' }
    expect(teste('training', w, { runs_per_week: '4' })).toMatchObject({ changes: { runs_per_week: 4 }, fehler: {} })
  })

  it('stören sich nicht an einem alten, unveränderten Renndatum', () => {
    expect(teste('hauptrennen', { ...E2, e2dt: '2026-01-01' }, { e2n: 'Neu' })).toMatchObject({ changes: { e2n: 'Neu' }, fehler: {} })
  })

  it('verlangen beim Einschalten des Vorbereitungsrennens alle Angaben, ausgeschaltet keine', () => {
    expect(teste('vorbereitung', E1, {}).fehler).toEqual({})
    expect(Object.keys(teste('vorbereitung', E1, { e1_enabled: true }).fehler).sort()).toEqual(['e1', 'e1d', 'e1dt', 'e1n'])
    expect(teste('vorbereitung', { ...E1, ...{ e1n: 'Test', e1d: '5 km', e1dt: '2026-05-01', e1h: 0, e1m: 20, e1s: 0 } },
      { e1_enabled: true, plan_event: 'e1' }).changes).toEqual({ e1_enabled: true, plan_event: 'e1' })
  })

  it('rechnen Gesamtzeiten in Sekunden um', () => {
    const w = { lthr: 170, threshold_pace_sec: 245 }
    const e = entwurfAus(LEISTUNG.schwelle, w)
    expect(e).toMatchObject({ threshold_pace_secm: '4', threshold_pace_secs: '5' })
    expect(pruefe(LEISTUNG.schwelle, { ...e, threshold_pace_secs: '10' }, w, GRENZEN, HEUTE)).toMatchObject(
      { changes: { threshold_pace_sec: 250 }, alle: { lthr: 170, threshold_pace_sec: 250 } })
    expect(pruefe(LEISTUNG.schwelle, { ...e, threshold_pace_secm: '1' }, w, GRENZEN, HEUTE).fehler.threshold_pace_sec).toBe('Erlaubt sind 2:00 bis 12:00.')
  })
})
