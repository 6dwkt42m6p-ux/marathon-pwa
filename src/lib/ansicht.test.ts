import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  ladeDarstellung, speichereDarstellung, raeumeSpeicherAuf,
  wirksameDarstellung, wendeDarstellungAn, HINTERGRUND, ALT_VIEW_KEY, THEME_KEY,
} from './ansicht'

const meta = () => document.querySelector('meta[name="theme-color"]')!.getAttribute('content')

describe('Ansicht und Darstellung', () => {
  beforeEach(() => {
    localStorage.clear()
    document.head.innerHTML = `<meta name="theme-color" content="#000000">`
    delete document.documentElement.dataset.mcTheme
  })

  it('Standard: dunkel', () => {
    expect(ladeDarstellung()).toBe('dunkel')
  })

  it('wird je Gerät gespeichert', () => {
    speichereDarstellung('auto')
    expect(ladeDarstellung()).toBe('auto')
  })

  it.each([null, '0', '1'])('Start entfernt nur den alten Schalter (Wert %s), Darstellung und Daten bleiben', wert => {
    const rest = { [THEME_KEY]: 'hell', coach_settings: '{"vdot":50}', github_sync_token: 't', strava_activities: '[]', mc_note_1: 'x' }
    for (const [k, v] of Object.entries(rest)) localStorage.setItem(k, v)
    if (wert !== null) localStorage.setItem(ALT_VIEW_KEY, wert)
    raeumeSpeicherAuf()
    expect({ ...localStorage }).toEqual(rest)
    expect(ladeDarstellung()).toBe('hell')
  })

  it('Automatisch folgt dem System', () => {
    expect(wirksameDarstellung('auto', true)).toBe('light')
    expect(wirksameDarstellung('auto', false)).toBe('dark')
    expect(wirksameDarstellung('hell', false)).toBe('light')
  })

  it('setzt html-Attribut und theme-color', () => {
    wendeDarstellungAn('light')
    expect(document.documentElement.dataset.mcTheme).toBe('light')
    expect(meta()).toBe(HINTERGRUND.light)
  })

  it('das Startskript in index.html nutzt dieselben Schlüssel und Farben', () => {
    const html = readFileSync('index.html', 'utf8')
    for (const wert of [THEME_KEY, HINTERGRUND.dark, HINTERGRUND.light]) expect(html).toContain(wert)
  })
})
