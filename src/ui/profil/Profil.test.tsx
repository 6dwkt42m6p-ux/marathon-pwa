// T-351: Profil — jede Einstellung vom iPhone änderbar, ausstehend/abgelehnt sichtbar, Export. Werte künstlich.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Profil from './Profil'
import { adoptSettings, pendingSettings } from '../../lib/appSettings'
import type { BereichProps } from '../shell/types'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const netz = vi.hoisted(() => ({ token: true, push: vi.fn(async () => {}) }))
vi.mock('../../lib/githubSync', async o => ({
  ...(await o<object>()), hasToken: () => netz.token, fetchSync: vi.fn(async () => ({ data: {}, sha: 's' })), pushSync: netz.push,
}))

const VALUES = {
  age: 30, weight: 70, height: 180, max_hr_input: 190, rest_hr: 50, hr_note: false, ref_dist_label: '10 km', rh: 0, rm: 45, rs: 0, ref_date: null,
  e1_enabled: false, e1n: 'Testlauf', e1d: '5 km', e1dt: '2026-05-01', e1h: 0, e1m: 20, e1s: 0, e2n: 'Stadtlauf', e2d: '10 km', e2dt: '2026-09-20',
  e2h: 0, e2m: 44, e2s: 0, runs_per_week: 5, run_days: ['Di', 'Mi', 'Fr', 'Sa', 'So'], current_weekly_km: 50, experience_level: 'mittel', fuel_gel_g: 25, fuel_max_gh: 75, ftp_watts: 0,
  ftp_test_date: null, active_profile: 'marathon', trips: [{ type: 'strand', start: '2026-07-01', end: '2026-07-08' }], race_result: null,
  threshold: null, css: null, roll_off: [], plan_event: 'e2',
}
const LIMITS = { weight: [40, 150], lthr: [100, 220], threshold_pace_sec: [120, 720] }
const stand = (results: unknown[] = []) => adoptSettings({ profile: { values: VALUES, limits: LIMITS, results } })

let c: HTMLDivElement, root: Root
const props = {
  settings: { raceDate1: '', raceDate2: '' }, onUpdate: vi.fn(), darstellung: 'auto', waehleDarstellung: vi.fn(), onAlteAnsicht: vi.fn(),
  activitiesVersion: 0, syncedFtp: null, syncedThreshold: null, route: { bereich: 'profil' }, gehe: vi.fn(), schliesse: vi.fn(), online: true,
} as unknown as BereichProps
const zeige = () => act(async () => root.render(<Profil {...props} />))
const zeile = (titel: string) => [...c.querySelectorAll('.mc-einstellung')].find(z => z.querySelector('h3')?.textContent === titel) as HTMLElement
const knopf = (in_: Element, name: string) => [...in_.querySelectorAll('button')].find(b => b.textContent?.trim() === name || b.getAttribute('aria-label') === name)!
const klick = (b: Element) => act(async () => { (b as HTMLElement).click() })
const feld = (in_: Element, name: string) => [...in_.querySelectorAll('input, select')].find(i =>
  i.getAttribute('aria-label') === name || i.closest('label')?.querySelector('span')?.textContent === name) as HTMLInputElement
const tippe = (el: HTMLElement, wert: string) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, wert)
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
})
const oeffne = async (titel: string) => { await klick(knopf(zeile(titel), `${titel} ändern`)); return zeile(titel) }
const gesendet = () => pendingSettings().map(m => m.changes)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-03-10T12:00:00'))
  localStorage.clear(); netz.token = true; netz.push.mockClear()
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.useRealTimers() })

describe('Profil', () => {
  it('erklärt den fehlenden Stand und bietet trotzdem Strava und Abgleich', async () => {
    await zeige()
    expect(c.textContent).toContain('Dein Mac hat noch keine Einstellungen gesendet')
    expect(zeile('Hauptrennen')).toBeUndefined()
    expect(c.textContent).toContain('Mit Strava verbinden')
    expect(c.textContent).toContain('Geräte-Abgleich')
  })

  it('zeigt je Gruppe den Stand in einer Zeile', async () => {
    stand(); await zeige()
    expect(zeile('Hauptrennen').textContent).toContain('Stadtlauf · 10 km')
    expect(zeile('Hauptrennen').textContent).toContain('Ziel 44:00')
    expect(zeile('Vorbereitungsrennen').textContent).toContain('Ausgeschaltet')
    expect(zeile('Schwelle').textContent).toContain('Automatisch')
  })

  it('sendet eine Änderung und zeigt sie als ausstehend', async () => {
    stand(); await zeige()
    const z = await oeffne('Körperdaten')
    await tippe(feld(z, 'Gewicht'), '71,5')
    await klick(knopf(z, 'Speichern'))
    expect(gesendet()).toEqual([{ weight: 71.5 }])
    expect(netz.push).toHaveBeenCalledOnce()
    expect(zeile('Körperdaten').textContent).toContain('71,5 kg')
    expect(zeile('Körperdaten').querySelector('[role=status]')!.textContent).toMatch(/Ausstehend.*sobald er an ist/)
  })

  it('hält ungültige Werte mit Grund zurück', async () => {
    stand(); await zeige()
    const z = await oeffne('Körperdaten')
    await tippe(feld(z, 'Gewicht'), '300')
    await klick(knopf(z, 'Speichern'))
    expect(z.textContent).toContain('Erlaubt sind 40 bis 150.')
    expect(feld(z, 'Gewicht').getAttribute('aria-invalid')).toBe('true')
    expect(gesendet()).toEqual([])
  })

  it('zeigt den Ablehnungsgrund vom Mac', async () => {
    stand([{ id: 'x', ts: '2026-03-09T10:00:00Z', keys: ['e2n'], ok: false, reason: 'Die beiden Rennen brauchen unterschiedliche Namen.' }])
    await zeige()
    expect(zeile('Hauptrennen').querySelector('[role=alert]')!.textContent).toBe('Nicht übernommen. Die beiden Rennen brauchen unterschiedliche Namen.')
  })

  it('sagt ohne Zugang, dass noch nichts gesendet ist', async () => {
    netz.token = false; stand(); await zeige()
    const z = await oeffne('Verpflegung')
    await tippe(feld(z, 'Kohlenhydrate je Gel'), '30')
    await klick(knopf(z, 'Speichern'))
    expect(zeile('Verpflegung').textContent).toContain('Noch nicht gesendet')
  })

  it('schaltet das Vorbereitungsrennen samt Event-Wahl', async () => {
    stand(); await zeige()
    const z = await oeffne('Vorbereitungsrennen')
    expect(feld(z, 'Name')).toBeUndefined()
    await klick(feld(z, 'Vorbereitungsrennen einplanen'))
    await tippe(feld(z, 'Der Plan richtet sich nach'), 'e1')
    await klick(knopf(z, 'Speichern'))
    expect(gesendet()).toEqual([{ e1_enabled: true, plan_event: 'e1' }])
  })

  it('ändert Reisen als ganze Liste', async () => {
    stand(); await zeige()
    const z = await oeffne('Reisen')
    await klick(knopf(z, 'Reise hinzufügen'))
    await klick(knopf(z, 'Speichern'))
    expect(z.textContent).toContain('Bitte Beginn und Ende angeben.')
    await tippe(feld(z, 'Beginn Reise 2'), '2026-08-10')
    await tippe(feld(z, 'Ende Reise 2'), '2026-08-10')
    await klick(knopf(z, 'Speichern'))
    expect(z.textContent).toContain('Das Ende muss nach dem Beginn liegen.')
    await tippe(feld(z, 'Ende Reise 2'), '2026-08-14')
    await tippe(feld(z, 'Art Reise 2'), 'arbeit')
    await klick(knopf(z, 'Reise 1 entfernen'))
    await klick(knopf(z, 'Speichern'))
    expect(gesendet()).toEqual([{ trips: [{ type: 'arbeit', start: '2026-08-10', end: '2026-08-14' }] }])
  })

  it('setzt Rennergebnis, Schwelle und Schwimmtest und nimmt sie zurück', async () => {
    stand(); await zeige()
    let z = await oeffne('Rennergebnis')
    await tippe(feld(z, 'Distanz'), '5 km'); await tippe(feld(z, 'Zeit, Minuten'), '21'); await tippe(feld(z, 'Datum'), '2026-03-01')
    await klick(knopf(z, 'Speichern'))
    z = await oeffne('Schwelle')
    await tippe(feld(z, 'Schwellenpuls'), '172'); await tippe(feld(z, 'Schwellentempo je Kilometer, Minuten'), '4'); await tippe(feld(z, 'Schwellentempo je Kilometer, Sekunden'), '30')
    await klick(knopf(z, 'Speichern'))
    expect(zeile('Schwelle').textContent).toContain('Puls 172 · 4:30 /km')
    z = await oeffne('Schwelle')
    await klick(knopf(z, 'Automatisch bestimmen'))
    z = await oeffne('Rennergebnis')
    await klick(knopf(z, 'Rennergebnis entfernen'))
    z = await oeffne('Schwimmen')
    await tippe(feld(z, 'Datum des Tests'), '2026-03-02'); await tippe(feld(z, 'Zeit über 400 m, Minuten'), '8'); await tippe(feld(z, 'Zeit über 200 m, Minuten'), '3')
    await klick(knopf(z, 'Speichern'))
    expect(gesendet()).toEqual([
      { race_result: { dist: '5 km', time_sec: 1260, date: '2026-03-01' } }, { threshold: { lthr: 172, pace_sec: 270 } },
      { threshold: null }, { race_result: null }, { css_test: { date: '2026-03-02', t400_sec: 480, t200_sec: 180 } },
    ])
  })

  it('bricht ohne Änderung ab, ohne etwas zu senden', async () => {
    stand(); await zeige()
    const z = await oeffne('Umfang und Ziel')
    await klick(knopf(z, 'Speichern'))
    expect(gesendet()).toEqual([])
    expect(zeile('Umfang und Ziel').querySelector('form')).toBeNull()
  })

  it('meldet beim Export fehlende Läufe und zeigt die übrigen Bereiche', async () => {
    await zeige()
    await klick(knopf(c, 'CSV herunterladen'))
    expect(c.textContent).toContain('sind keine Läufe der letzten 52 Wochen gespeichert')
    expect(c.textContent).toContain('Trainingsdaten')
    expect(c.textContent).toContain('Begriffe')
    expect(c.textContent).toContain('Zur alten Ansicht')
  })

  it('lädt die Läufe als CSV herunter', async () => {
    localStorage.setItem('strava_activities', JSON.stringify([{
      id: 1, name: 'Lauf', type: 'Run', sport_type: 'Run', start_date: '2026-03-01T07:00:00Z', start_date_local: '2026-03-01T08:00:00Z',
      distance: 10000, moving_time: 3000, total_elevation_gain: 0, average_speed: 3.33,
    }]))
    let blob: Blob | null = null, datei = ''
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return 'blob:x' }) as any
    URL.revokeObjectURL = vi.fn()
    const spion = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { datei = this.download })
    await zeige()
    await klick(knopf(c, 'CSV herunterladen'))
    spion.mockRestore()
    expect(datei).toMatch(/\.csv$/)
    expect(blob!.size).toBeGreaterThan(80)
    expect(c.textContent).toContain('Datei erstellt.')
  })
})
