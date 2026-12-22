// T-335: Ersatz für AbortSignal.timeout (fehlt vor iOS 16).
import { it, expect, vi, afterEach } from 'vitest'
import { fetchSync } from './githubSync'

const original = AbortSignal.timeout
afterEach(() => { AbortSignal.timeout = original; vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear() })
const missing = () => { AbortSignal.timeout = undefined as unknown as typeof original; localStorage.setItem('github_sync_token', 't') }

it('ohne AbortSignal.timeout: Lesen klappt, Timer wird aufgeräumt', async () => {
  missing(); vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ content: btoa('{}'), sha: 's' }) })))
  await expect(fetchSync(true)).resolves.toEqual({ data: {}, sha: 's' })
  expect(vi.getTimerCount()).toBe(0)
})

for (const [name, hang] of [['die Antwort', 'fetch'], ['der Body', 'body']] as const)
it(`ohne AbortSignal.timeout: hängt ${name}, bricht der Request nach 15 s ab`, async () => {
  missing(); vi.useFakeTimers()
  const aborted = (s: AbortSignal) => new Promise<never>((_, rej) => s.addEventListener('abort', () => rej(new Error('abort'))))
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o: RequestInit) =>
    hang === 'fetch' ? aborted(o.signal!) : { ok: true, status: 200, json: () => aborted(o.signal!) }))
  const result = expect(fetchSync(true)).rejects.toThrow('abort')
  await vi.advanceTimersByTimeAsync(15_000)
  await result
  expect(vi.getTimerCount()).toBe(0)
})
