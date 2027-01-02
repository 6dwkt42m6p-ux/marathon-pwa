// T-339: Verpflegungseingabe an der Einheit („Wie war’s?“) — Sichtbarkeit, Speichern, unveränderte Werte, Wire-Payload.
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SyncedPlan } from '../../lib/githubSync'
import Notiz from './Notiz'
import { parseAllActivities, type StravaActivity } from '../../lib/strava'
import { loadNote } from '../../lib/storage'
import { loadPendingNoteMutations, type SyncedNote } from '../../lib/notesSync'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FUEL = { carbs_g: 70, gut: 4, dur_min: 120, date: '2026-12-19' }
let c: HTMLDivElement, root: Root
beforeEach(() => {
  localStorage.clear()  // kein Token → kein Netz, die Mutation bleibt in der lokalen Queue
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('kein Netz') }))
  c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c)
})
afterEach(() => { act(() => root.unmount()); c.remove(); vi.unstubAllGlobals() })

// 00:10 Ortszeit: in UTC wäre es noch der Vortag.
const activity = (moving: number, elapsed = moving) => parseAllActivities([{
  id: 7, name: 'Lauf', type: 'Run', sport_type: 'Run', distance: 24000, moving_time: moving, elapsed_time: elapsed,
  start_date: '2026-12-19T23:10:00Z', start_date_local: '2026-12-20T00:10:00Z', total_elevation_gain: 0,
} as unknown as StravaActivity])[0]

function show(o: { sec?: number; elapsed?: number; synced?: Partial<SyncedNote>; gelG?: number } = {}) {
  const a = activity(o.sec ?? 7200, o.elapsed)
  const notes = o.synced ? { '7': { text: '', rating: null, saved_at: '2026-12-20T08:00:00Z', ...o.synced } } : undefined
  const plan = { notes, ...(o.gelG ? { fuel: { gel_g: o.gelG } } : {}) } as unknown as SyncedPlan
  act(() => root.render(<Notiz akt={a} plan={plan} onGespeichert={() => {}} />))
}
const btn = (label: string) => [...c.querySelectorAll('button')]
  .find(b => b.getAttribute('aria-label') === label || b.textContent === label) as HTMLButtonElement
const tap = (label: string) => act(async () => { btn(label).click() })
const type = (v: string) => act(async () => {
  const t = c.querySelector('textarea')!
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(t, v)
  t.dispatchEvent(new Event('input', { bubbles: true }))
})
const queue = () => loadPendingNoteMutations()

it('nur ab 90 min bewegter Zeit', () => {
  show({ sec: 5399, elapsed: 7200 }); expect(c.textContent).not.toContain('Gels')
  show({ sec: 5400 }); expect(c.textContent).toContain('Gels')
})

it('speichert nur Verpflegung: ohne Text und Sterne, lokaler Lauftag, Gelgröße vom Desktop', async () => {
  show({ gelG: 25 })
  expect(btn('Speichern').disabled).toBe(true)
  await tap('Ein Gel mehr'); await tap('Ein Gel mehr')
  expect(c.textContent).toContain('50 g')
  expect(btn('Speichern').disabled).toBe(true)
  expect(c.textContent).toContain('Magengefühl fehlt')
  await tap('Magengefühl 4 von 5')
  await tap('Speichern')
  const fuel = { carbs_g: 50, gut: 4, dur_min: 120, date: '2026-12-20' }
  expect(queue()).toEqual([{ type: 'save', activity_id: 7, text: '', rating: 0, ts: expect.any(String), fuel }])
  expect(loadNote(7)).toMatchObject({ text: '', rating: 0, fuel })
})

it('0 Gels erlaubt; nur Magengefühl gesetzt: Hinweis und kein Speichern', async () => {
  show()
  await type('Text'); await tap('Magengefühl 5 von 5')
  expect(c.textContent).toContain('Gels fehlen')
  expect(btn('Speichern').disabled).toBe(true)
  await tap('Ein Gel weniger'); await tap('Speichern')
  expect(queue()[0].fuel).toMatchObject({ carbs_g: 0, gut: 5 })
})

it('Text ändern lässt 70 g unberührt und sendet kein fuel', async () => {
  show({ synced: { text: 'a', fuel: FUEL } })
  expect(c.textContent).toContain('70 g')
  await type('b'); await tap('Speichern')
  expect('fuel' in queue()[0]).toBe(false)
  expect(queue()[0].rating).toBe(0)
  expect(loadNote(7)!.fuel).toEqual(FUEL)
})

it('nur das Magengefühl ändern behält 70 g', async () => {
  show({ synced: { text: 'a', fuel: FUEL } })
  await tap('Magengefühl 2 von 5'); await tap('Speichern')
  expect(queue()[0].fuel).toMatchObject({ carbs_g: 70, gut: 2 })
})

it('ohne Verpflegung bleibt die Payload wie bisher', async () => {
  show(); await type('x'); await tap('Speichern')
  expect(Object.keys(queue()[0]).sort()).toEqual(['activity_id', 'rating', 'text', 'ts', 'type'])
  expect('fuel' in loadNote(7)!).toBe(false)
})

it('Eintrag entfernen sendet null; war sonst nichts notiert, wird die Notiz gelöscht', async () => {
  show({ synced: { text: 'a', fuel: FUEL } })
  await tap('Verpflegung entfernen'); await tap('Speichern')
  expect(queue()[0].fuel).toBeNull()
  expect(loadNote(7)!.fuel).toBeNull()
  await type(''); expect(btn('Speichern').disabled).toBe(true)
})

it('reine Verpflegungsnotiz geleert und gespeichert = gelöscht', async () => {
  show({ synced: { fuel: FUEL } })
  await tap('Verpflegung entfernen'); await tap('Speichern')
  expect(queue()[0].type).toBe('delete')
})

it('nach dem Löschen neu gespeichert: alter Desktop-Wert lebt nicht wieder auf', async () => {
  show({ synced: { text: 'a', fuel: FUEL } })
  await tap('Löschen'); await type('neu'); await tap('Speichern')
  expect(queue()).toHaveLength(1)
  expect(queue()[0].fuel).toBeNull()
})

it('entfernt, danach nur Text geändert: die Löschung bleibt lokal und in der Queue', async () => {
  show({ synced: { text: 'a', fuel: FUEL } })
  await tap('Verpflegung entfernen'); await tap('Speichern')
  await type('b'); await tap('Speichern')
  expect(loadNote(7)!.fuel).toBeNull()
  expect(queue()).toHaveLength(1)
  expect(queue()[0]).toMatchObject({ text: 'b', fuel: null })
})

it('gleich nach dem Setzen nur Text geändert: fuel bleibt in der Queue', async () => {
  show(); await tap('Ein Gel mehr'); await tap('Magengefühl 3 von 5'); await tap('Speichern')
  await type('b'); await tap('Speichern')
  expect(queue()).toHaveLength(1)
  expect(queue()[0]).toMatchObject({ text: 'b', fuel: { carbs_g: 30, gut: 3 } })
})

it('Touch-Ziele der Eingabe sind mindestens 44 px', () => {
  show({ synced: { text: 'a', fuel: FUEL } })
  expect(c.querySelectorAll('.mc-zaehler button')).toHaveLength(2)
  expect(c.querySelectorAll('.mc-wahl button')).toHaveLength(10)
  // Maße stehen im Stylesheet; jsdom rechnet sie nicht aus.
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'einheiten.css'), 'utf-8')
  const px = (regel: RegExp) => Number(css.match(regel)![1])
  expect(px(/\.mc \.mc-wahl button \{[^}]*?min-height: (\d+)px/)).toBeGreaterThanOrEqual(44)
  expect(px(/\.mc \.mc-zaehler button \{[^}]*?height: (\d+)px/)).toBeGreaterThanOrEqual(44)
})

it('Desktop-Stand trifft erst nach dem Öffnen ein: Speichern löscht dessen Protokoll nicht', async () => {
  show()
  show({ synced: { text: 'a', fuel: FUEL } })
  await type('Text vom Handy'); await tap('Speichern')
  expect(queue()).toHaveLength(1)
  expect('fuel' in queue()[0]).toBe(false)
})
