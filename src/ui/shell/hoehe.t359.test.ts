// T-359: installierte App nutzt auf dem iPhone die volle Bildschirmhöhe.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(process.cwd(), 'src/ui/shell/ui.css'), 'utf8')

describe('T-359 Höhe der neuen Ansicht', () => {
  it('installiert gilt 100vh, im Browser 100dvh', () => {
    expect(css).toMatch(/\.mc \{[^}]*--mc-hoehe: 100dvh;[^}]*height: var\(--mc-hoehe\)/)
    expect(css).toMatch(/@media \(display-mode: standalone\) \{ \.mc \{ --mc-hoehe: 100vh; \} \}/)
  })
  it('html und body wachsen mit, sonst kappt ihr overflow: hidden den unteren Rand', () => {
    expect(css).toMatch(/@media \(display-mode: standalone\) \{ html\[data-mc-theme\], html\[data-mc-theme\] body \{ height: 100vh; \} \}/)
  })
  it('das Blatt von unten hängt am Rahmen, nicht am zu kurzen iOS-Viewport', () => {
    expect(css).toMatch(/\.mc \{[^}]*contain: layout/)
    expect(css).toMatch(/\.mc-blatt \{[^}]*max-height: calc\(var\(--mc-hoehe\)/)
  })
})
