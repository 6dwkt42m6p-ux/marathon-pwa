// T-360: Apple-Look — Systemschrift, Glas nur auf Bedienelementen, deckend bei „Transparenz reduzieren“.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ui = resolve(process.cwd(), 'src/ui')
const css = readFileSync(resolve(ui, 'shell/ui.css'), 'utf8')
const alle = readdirSync(ui, { recursive: true }).map(String).filter(f => f.endsWith('.css'))
  .map(f => readFileSync(resolve(ui, f), 'utf8')).join('\n')

describe('T-360 Apple-Look', () => {
  it('Systemschrift statt Barlow', () => {
    expect(css).toContain('font-family: -apple-system')
    expect(alle).not.toMatch(/Barlow|@font-face/)
  })
  it('Glas nur auf Leiste, Menü, runden Knöpfen und Blatt', () => {
    expect(alle.match(/^[^\n]*\{[^}]*[^-]backdrop-filter: var\(--mc-unschaerfe\)/gm)).toHaveLength(1)
    expect(css).toMatch(/\n\.mc-leiste, \.mc-menue, \.mc-kopf button\.mc-rund, \.mc-blatt \{[^}]*backdrop-filter/)
  })
  it('Transparenz reduzieren macht das Glas deckend', () => {
    expect(css).toMatch(/prefers-reduced-transparency: reduce\) \{[^@]*--mc-glas: var\(--mc-card\)[^@]*--mc-unschaerfe: none/)
  })
})
