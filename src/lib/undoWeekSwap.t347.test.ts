// T-347: Rückgängig schreibt nur, wenn die Woche noch den eigenen Tausch trägt.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setToken } from './githubSync'
import { undoWeekSwap, resetWeekSaveStatus } from './syncActions'
import { isWeekOverridePending, markWeekOverridePending, saveWeekMap } from './storage'

const WK = '2026-12-21'
const EIGEN = { Sa: 'So' }
let remote: Record<string, string>, puts: Record<string, unknown>[], offline: boolean, konflikt: Record<string, string> | null

beforeEach(() => {
  localStorage.clear(); resetWeekSaveStatus()
  remote = EIGEN; puts = []; offline = false; konflikt = null
  setToken('kuenstlich')
  vi.stubGlobal('fetch', vi.fn(async (_u: string, opts?: RequestInit) => {
    if (offline) throw new TypeError('offline')
    if (opts?.method === 'PUT') {
      if (konflikt) { remote = konflikt; konflikt = null; return new Response('', { status: 409 }) }
      const data = JSON.parse(atob(JSON.parse(opts.body as string).content))
      puts.push(data.weekOverrides[WK]); remote = data.weekOverrides[WK]
      return new Response(JSON.stringify({ content: { sha: 'neu' } }))
    }
    return new Response(JSON.stringify({ sha: 'a', content: btoa(JSON.stringify({ weekOverrides: { [WK]: remote } })) }))
  }))
})

describe('undoWeekSwap', () => {
  it('stellt den Stand davor wieder her', async () => {
    expect(await undoWeekSwap(WK, EIGEN, {})).toBe('ok')
    expect(puts).toEqual([{}])
    expect(isWeekOverridePending(WK)).toBe(false)
  })

  it('schreibt nichts, wenn die Woche anderswo geändert wurde', async () => {
    remote = { Di: 'Mi' }
    expect(await undoWeekSwap(WK, EIGEN, {})).toBe('ueberholt')
    expect(puts).toEqual([])
  })

  it('prüft beim 409 erneut', async () => {
    konflikt = { Di: 'Mi' }
    expect(await undoWeekSwap(WK, EIGEN, {})).toBe('ueberholt')
    expect(puts).toEqual([])
  })

  it('eigener Tausch noch nicht übertragen: Stand davor auf dem Server ist in Ordnung', async () => {
    saveWeekMap(WK, EIGEN); markWeekOverridePending(WK); remote = {}
    expect(await undoWeekSwap(WK, EIGEN, {})).toBe('ok')
    expect(isWeekOverridePending(WK)).toBe(false)
  })

  it('ohne Netz: nur ein noch nicht übertragener Tausch wird lokal zurückgenommen', async () => {
    offline = true
    expect(await undoWeekSwap(WK, EIGEN, {})).toBe('ungeprueft')
    expect(isWeekOverridePending(WK)).toBe(false)
    saveWeekMap(WK, EIGEN); markWeekOverridePending(WK)
    expect(await undoWeekSwap(WK, EIGEN, {})).toBe('ok')
    expect(isWeekOverridePending(WK)).toBe(true)
  })
})
