// T-335 Review 1: alle Kombinationen state × pending × stored — „Erneut senden“ sendet immer die zuletzt
// gewünschte Map und fällt nie auf {} zurück.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { SaveStatus } from './TodayWorkout'
import { saveWeekMap, markWeekOverridePending } from '../lib/storage'
import * as syncActions from '../lib/syncActions'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const WK = '2026-12-14'
const LAST = { Di: 'Sa', Sa: 'Di' }, LOCAL = { Di: 'Mi', Mi: 'Di' }
let c: HTMLDivElement, root: Root
beforeEach(() => { localStorage.clear(); c = document.createElement('div'); document.body.appendChild(c); root = createRoot(c) })
afterEach(async () => { await act(async () => root.unmount()); c.remove(); vi.restoreAllMocks() })

const STATES = [undefined, 'saving', 'saved', 'failed', 'noToken'] as const
const CASES = STATES.flatMap(state => [false, true].flatMap(pending =>
  (state ? [true, false] : [true]).flatMap(stored =>
    [['Tausch', LAST, LOCAL], ['Reset', {}, {}]].map(([art, last, localMap]) =>
      ({ state, pending, stored, art: art as string, last: last as Record<string, string>, localMap: localMap as Record<string, string> })))))

it.each(CASES)('$art: state=$state pending=$pending stored=$stored', async ({ state, pending, stored, last, localMap }) => {
  if (pending) { saveWeekMap(WK, localMap); markWeekOverridePending(WK) }
  const save = state && { state, stored, map: last, error: null, access: false }
  vi.spyOn(syncActions, 'weekSaveStatus').mockReturnValue(save)
  const onRetry = vi.fn()
  await act(async () => root.render(<SaveStatus weekKey={WK} onRetry={onRetry} />))

  const lost = !stored && (state === 'failed' || state === 'noToken')
  const open = lost || (pending && state !== 'saving' && !(state === 'saved' && !stored))
  const button = c.querySelector('button')
  expect(!!button).toBe(open)
  if (button) {
    await act(async () => button.click())
    // Ohne lokal gespeicherten letzten Versuch ist dessen Map die gewünschte, sonst die pendende Kopie.
    expect(onRetry.mock.calls).toEqual([[!stored ? last : pending ? localMap : last]])
  }
  const text = c.textContent!
  if (state === 'noToken') expect(text.includes('ohne GitHub-Token')).toBe(stored && pending)
  if (!open && state && state !== 'saving') expect(text).toBe('✓ Gespeichert')
  if (!open && !state) expect(text).toBe('')
  if (lost) expect(text).toContain('Nicht gespeichert')
})
