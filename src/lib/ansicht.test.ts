import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  ladeNeueAnsicht, speichereNeueAnsicht, ladeDarstellung, speichereDarstellung,
  wirksameDarstellung, wendeDarstellungAn, entferneDarstellung, HINTERGRUND, VIEW_KEY, THEME_KEY, ALTE_THEME_COLOR,
} from './ansicht'

const meta = () => document.querySelector('meta[name="theme-color"]')!.getAttribute('content')

describe('Ansicht und Darstellung', () => {
  beforeEach(() => {
    localStorage.clear()
    document.head.innerHTML = `<meta name="theme-color" content="${ALTE_THEME_COLOR}">`
    delete document.documentElement.dataset.mcTheme
  })

  it('Standard: alte Ansicht, dunkel', () => {
    expect(ladeNeueAnsicht()).toBe(false)
    expect(ladeDarstellung()).toBe('dunkel')
  })

  it('wird je Gerät gespeichert', () => {
    speichereNeueAnsicht(true)
    speichereDarstellung('auto')
    expect(ladeNeueAnsicht()).toBe(true)
    expect(ladeDarstellung()).toBe('auto')
  })

  it('Automatisch folgt dem System', () => {
    expect(wirksameDarstellung('auto', true)).toBe('light')
    expect(wirksameDarstellung('auto', false)).toBe('dark')
    expect(wirksameDarstellung('hell', false)).toBe('light')
  })

  it('setzt html-Attribut und theme-color und räumt beides wieder ab', () => {
    wendeDarstellungAn('light')
    expect(document.documentElement.dataset.mcTheme).toBe('light')
    expect(meta()).toBe(HINTERGRUND.light)
    entferneDarstellung()
    expect(document.documentElement.dataset.mcTheme).toBeUndefined()
    expect(meta()).toBe(ALTE_THEME_COLOR)
  })

  it('das Startskript in index.html nutzt dieselben Schlüssel und Farben', () => {
    const html = readFileSync('index.html', 'utf8')
    for (const wert of [VIEW_KEY, THEME_KEY, HINTERGRUND.dark, HINTERGRUND.light]) expect(html).toContain(wert)
  })
})
