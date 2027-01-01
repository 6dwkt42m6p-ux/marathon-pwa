// T-363: Eine Klasse wird nur in einer CSS-Datei als Grundregel angelegt. Alle Dateien gelten in der ganzen App,
// ein zweites `.mc-tage` im Profil hat sonst die Tageslisten in Plan und Einheiten zerlegt.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ui = resolve(process.cwd(), 'src/ui')

describe('T-363 CSS-Klassen ohne Doppelbelegung', () => {
  it('keine Grundregel derselben Klasse in zwei Dateien', () => {
    const orte = new Map<string, Set<string>>()
    for (const datei of readdirSync(ui, { recursive: true }).map(String).filter(f => f.endsWith('.css'))) {
      const css = readFileSync(resolve(ui, datei), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const [, selektoren] of css.matchAll(/([^{}]+)\{/g)) {
        for (const s of selektoren.split(',').map(t => t.trim()).filter(t => /^\.mc-[\w-]+$/.test(t))) {
          orte.set(s, (orte.get(s) ?? new Set()).add(datei))
        }
      }
    }
    expect(orte.size).toBeGreaterThan(50)
    expect([...orte].filter(([, d]) => d.size > 1).map(([s, d]) => `${s}: ${[...d].join(', ')}`)).toEqual([])
  })
})
