// T-365: Blatt liegt auf dem iPhone über der Leiste; die Seite springt beim Wechsel der Fenstergröße nicht weg.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Detailfeld from '../bausteine/Detailfeld'
import { useFeldInSicht } from '../plan/useFeldInSicht'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mc: HTMLDivElement, rolle: HTMLDivElement, root: Root
beforeEach(() => {
  mc = document.body.appendChild(document.createElement('div'))
  mc.className = 'mc'
  rolle = mc.appendChild(document.createElement('div'))
  rolle.className = 'mc-rolle'
  root = createRoot(rolle)
})
afterEach(() => { act(() => root.unmount()); mc.remove(); vi.unstubAllGlobals() })

describe('T-365 Blatt von unten', () => {
  it('hängt am Rahmen statt im Scrollbereich, sonst deckt die Leiste auf iOS das Ende zu', async () => {
    await act(async () => root.render(<Detailfeld titel="Lauf" onZu={() => {}}>x</Detailfeld>))
    expect(mc.querySelector('.mc-blatt')?.parentElement).toBe(mc)
    expect(mc.querySelector('.mc-schleier')?.parentElement).toBe(mc)
  })
  it('der Scrollbereich bildet auf iOS keine eigene Ebene', () => {
    expect(readFileSync(resolve(process.cwd(), 'src/ui/shell/ui.css'), 'utf8')).not.toContain('-webkit-overflow-scrolling')
  })
})

describe('T-365 Feld neben der Woche', () => {
  const baue = (oben: number) => {
    act(() => root.unmount())  // leert rolle, deshalb vor dem Anhängen
    root = createRoot(document.createElement('div'))
    const platz = document.createElement('div')
    const lage = { oben }
    rolle.append(document.createElement('div'), platz)
    Object.defineProperty(platz, 'offsetTop', { get: () => lage.oben })
    platz.scrollIntoView = vi.fn(() => { rolle.scrollTop = 300 })
    return { platz, lage }
  }
  function Probe({ platz }: { platz: HTMLElement }) { useFeldInSicht(platz, 'a'); return null }
  const zeige = async (platz: HTMLElement) => {
    await act(async () => root.render(<Probe platz={platz} />))
  }

  it('daneben: kein Scrollen', async () => {
    const { platz } = baue(0)
    await zeige(platz)
    expect(platz.scrollIntoView).not.toHaveBeenCalled()
  })
  it('darunter: in Sicht holen; rückt es durch Vergrößern daneben, zurück nach oben', async () => {
    const { platz, lage } = baue(500)
    await zeige(platz)
    expect(rolle.scrollTop).toBe(300)
    window.dispatchEvent(new Event('resize'))
    expect(rolle.scrollTop).toBe(300)
    lage.oben = 0
    window.dispatchEvent(new Event('resize'))
    expect(rolle.scrollTop).toBe(0)
  })
})
