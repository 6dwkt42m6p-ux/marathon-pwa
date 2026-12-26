// T-346: Gerüst der neuen Ansicht — Navigation, Adressen, Darstellung, Fehlergrenze, Detailfeld.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.mock('../heute/Heute', () => ({ default: () => <p>Inhalt Heute</p> }))
vi.mock('../plan/Plan', () => ({ default: () => { throw new Error('kaputt') } }))
vi.mock('../einheiten/Einheiten', () => ({ default: () => <p>Inhalt Einheiten</p> }))
vi.mock('../form/Form', () => ({ default: ({ route }: { route: { detail?: string } }) => <p>Inhalt Form {route.detail}</p> }))
vi.mock('../profil/Profil', () => ({ default: () => <p>Inhalt Profil</p> }))

import NeueAnsicht from './NeueAnsicht'
import Detailfeld from '../bausteine/Detailfeld'
import { loadSettings } from '../../lib/storage'
import type { AppDaten } from './types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const daten = (): AppDaten => ({
  settings: loadSettings(), onUpdate: () => {}, activitiesVersion: 0, effectiveVdot: 50, vdotSynchron: true,
  usingDefaultVdot: false, syncedFtp: null, syncedThreshold: null, online: true, speicherWarnung: null,
  onWarnungZu: () => {}, onAlteAnsicht: () => {},
})

let box: HTMLDivElement
let root: Root

const zeige = async () => { await act(async () => root.render(<NeueAnsicht {...daten()} />)) }
const knopf = (text: string) => [...box.querySelectorAll('button')].find(b => b.textContent === text || b.getAttribute('aria-label') === text)!
const klick = async (text: string) => { await act(async () => { knopf(text).click() }) }
const leiste = () => [...box.querySelectorAll('nav button')].map(b => b.textContent)

function fenster(breit: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: breit && q.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {},
  }))
}

describe('Neue Ansicht: Rahmen', () => {
  beforeEach(() => {
    localStorage.clear()
    window.history.replaceState(null, '', '/')
    box = document.body.appendChild(document.createElement('div'))
    root = createRoot(box)
  })
  afterEach(() => {
    act(() => root.unmount())
    box.remove()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('schmal: Leiste mit 4 Bereichen, Profil oben rechts, Adresse folgt', async () => {
    await zeige()
    expect(leiste()).toEqual(['Heute', 'Plan', 'Einheiten', 'Form'])
    await klick('Profil und Einstellungen')
    expect(window.location.hash).toBe('#/profil')
    expect(box.textContent).toContain('Inhalt Profil')
  })

  it('ab 900 px: Menü mit Profil und Darstellungsschalter', async () => {
    fenster(true)
    await zeige()
    expect(leiste()).toEqual(['Heute', 'Plan', 'Einheiten', 'Form', 'Profil', 'Heller Modus'])
    await klick('Heller Modus')
    expect(document.documentElement.dataset.mcTheme).toBe('light')
    expect(localStorage.getItem('mc_darstellung')).toBe('hell')
  })

  it('Adresse beim Laden und bei Zurück', async () => {
    window.history.replaceState(null, '', '/#/form/tempo')
    await zeige()
    expect(box.textContent).toContain('Inhalt Form tempo')
    await act(async () => {
      window.history.replaceState(null, '', '/#/heute')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(box.textContent).toContain('Inhalt Heute')
  })

  it('Strava-Rückkehr öffnet das Profil und behält die Query', async () => {
    window.history.replaceState(null, '', '/?code=abc&state=x')
    await zeige()
    expect(box.textContent).toContain('Inhalt Profil')
    expect(window.location.search).toBe('?code=abc&state=x')
    expect(window.location.hash).toBe('#/profil')
  })

  it('ein kaputter Bereich lässt die anderen laufen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await zeige()
    await klick('Plan')
    expect(box.querySelector('[role="alert"]')!.textContent).toContain('nicht anzeigen')
    await klick('Form')
    expect(box.textContent).toContain('Inhalt Form')
    expect(box.querySelector('[role="alert"]')).toBeNull()
  })

  it('Verlassen räumt die Darstellung wieder ab', async () => {
    await zeige()
    expect(document.documentElement.dataset.mcTheme).toBe('dark')
    act(() => root.unmount())
    expect(document.documentElement.dataset.mcTheme).toBeUndefined()
    root = createRoot(box)
  })

  it('Detailfeld: schmal ein Dialog mit Escape, breit eine Region', async () => {
    const zu = vi.fn()
    await act(async () => root.render(<Detailfeld titel="Lauf" onZu={zu}>x</Detailfeld>))
    const dialog = box.querySelector('[role="dialog"]')!
    act(() => { dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(zu).toHaveBeenCalled()
    fenster(true)
    await act(async () => root.render(<Detailfeld key="b" titel="Lauf" onZu={zu}>x</Detailfeld>))
    expect(box.querySelector('[role="region"]')).not.toBeNull()
  })
})
