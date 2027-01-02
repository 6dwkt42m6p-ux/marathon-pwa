// T-297 Fix-Loop 1 Punkt 4: Verletzungspause, die nicht gesendet wurde (kein Token / Token während des
// Fetch entfernt → pushInjuryMutation liefert false) → sichtbare Meldung, KEIN „Wartet auf Desktop“-Overlay.
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Profil from './Profil'
import type { BereichProps } from '../shell/types'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../lib/githubSync', async () => {
  const actual = await vi.importActual<typeof import('../../lib/githubSync')>('../../lib/githubSync')
  return { ...actual, hasToken: vi.fn(() => true), fetchSync: vi.fn(async () => null) }
})
vi.mock('../../lib/syncActions', async o => ({ ...(await o<object>()), pushInjuryMutation: vi.fn(), flushPendingSync: vi.fn() }))

import { pushInjuryMutation } from '../../lib/syncActions'

const props = {
  settings: { raceDate1: '', raceDate2: '' }, onUpdate: vi.fn(), darstellung: 'auto', waehleDarstellung: vi.fn(),
  activitiesVersion: 0, syncedFtp: null, syncedThreshold: null, route: { bereich: 'profil' }, gehe: vi.fn(), schliesse: vi.fn(), online: true,
} as unknown as BereichProps

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  vi.clearAllMocks()
})

async function clickStartBreak() {
  await act(async () => { root.render(<Profil {...props} />) })
  const knopf = (name: string) => [...container.querySelectorAll('button')]
    .find(b => b.textContent === name || b.getAttribute('aria-label') === name)!
  await act(async () => { knopf('Verletzungspause eintragen').click() })
  expect(knopf('Pause eintragen').disabled).toBe(false)
  await act(async () => { knopf('Pause eintragen').click(); await Promise.resolve() })
}

describe('Profil Verletzungspause — Token-Policy (T-297 FL1)', () => {
  it('nicht gesendet (false) → Fehlermeldung, kein Overlay', async () => {
    ;(pushInjuryMutation as unknown as Mock).mockResolvedValue(false)
    await clickStartBreak()
    expect(container.textContent).toContain('Kein GitHub-Token — Eingabe nicht gesendet')
    expect(container.textContent).not.toContain('Ausstehend. Dein Mac übernimmt')
  })

  it('gesendet (true) → Overlay, keine Fehlermeldung', async () => {
    ;(pushInjuryMutation as unknown as Mock).mockResolvedValue(true)
    await clickStartBreak()
    expect(container.textContent).toContain('Ausstehend. Dein Mac übernimmt')
    expect(container.textContent).not.toContain('Kein GitHub-Token')
  })
})
