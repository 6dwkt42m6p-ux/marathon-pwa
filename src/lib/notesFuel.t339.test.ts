// T-339: Verpflegung in der Laufnotiz — Wire-Vertrag, Kompaktierung, Abgleich,
// alte/neue PWA × alter/neuer Desktop (beide Desktops als Simulator).
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import {
  appendPendingNoteMutation, buildSaveNoteMutation, buildDeleteNoteMutation, compactNoteMutations,
  loadPendingNoteMutations, markNoteMutationsPushed, mergeNoteMutationQueue,
  reconcilePendingNoteMutations, resolveNote, resolvePendingNoteMutation,
  type NoteMutation, type SyncedNote,
} from './notesSync'
import { loadNote, saveNote, type FuelLog } from './storage'

const F: FuelLog = { carbs_g: 90, gut: 4, dur_min: 120, date: '2026-12-20' }
const F2: FuelLog = { ...F, carbs_g: 60, gut: 2 }
const T = (min: number) => `2026-12-20T10:${String(min).padStart(2, '0')}:00.000Z`
const save = (text: string, rating: number, ts: string, fuel?: FuelLog | null): NoteMutation =>
  ({ type: 'save', activity_id: 1, text, rating, ts, ...(fuel !== undefined ? { fuel } : {}) })
const del = (ts: string): NoteMutation => ({ type: 'delete', activity_id: 1, ts })

type Notes = Record<string, SyncedNote>
type Desktop = (queue: NoteMutation[], notes: Notes, now: string) => { noteMutations: NoteMutation[]; notes: Notes }
const newDesktop: Desktop = (queue, notes, now) => {
  const out = { ...notes }
  for (const m of queue) {
    const k = String(m.activity_id)
    if (m.type === 'delete') { delete out[k]; continue }
    const fuel = 'fuel' in m ? m.fuel : out[k]?.fuel
    out[k] = { text: (m.text ?? '').trim(), rating: m.rating ? Math.max(1, Math.min(5, m.rating)) : null,
      saved_at: now, ...(fuel ? { fuel } : {}) }
  }
  return { noteMutations: [], notes: out }
}
const oldDesktop: Desktop = (queue, notes, now) => {
  const out = { ...notes }
  for (const m of queue) {
    const k = String(m.activity_id)
    if (m.type === 'delete') { delete out[k]; continue }
    out[k] = { text: (m.text ?? '').trim(), rating: Math.max(1, Math.min(5, m.rating ?? 0)), saved_at: now }
  }
  return { noteMutations: [], notes: out }
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.useRealTimers())

describe('Mutation und lokale Notiz', () => {
  it('fuel fehlt ohne Angabe; null und Objekt werden gesendet', () => {
    expect('fuel' in buildSaveNoteMutation(1, 'x', 0)).toBe(false)
    expect(buildSaveNoteMutation(1, 'x', 0).rating).toBe(0)
    expect(buildSaveNoteMutation(1, '', 0, null).fuel).toBeNull()
    expect(buildSaveNoteMutation(1, '', 0, F).fuel).toEqual(F)
  })
  it('saveNote hält fuel, lässt den Schlüssel sonst weg; alte Notiz bleibt lesbar', () => {
    saveNote(1, '', 0, F)
    expect(loadNote(1)!.fuel).toEqual(F)
    saveNote(2, 'x', 3)
    expect('fuel' in loadNote(2)!).toBe(false)
    const old = { text: 'alt', rating: 4, savedAt: T(0) }
    localStorage.setItem('note_3', JSON.stringify(old))
    expect(resolveNote(loadNote(3), null)).toEqual(old)
  })
})

describe('Kompaktierung', () => {
  it('neuere ohne fuel übernimmt fuel der älteren, unabhängig von der Reihenfolge', () => {
    const a = save('A', 3, T(1), F), b = save('B', 4, T(2)), c = save('C', 5, T(3))
    for (const list of [[a, b, c], [c, b, a], [b, a, c]]) {
      expect(compactNoteMutations(list)).toEqual([{ ...c, fuel: F }])
    }
  })
  it('fuel: null der älteren wird ebenfalls übernommen', () => {
    expect(compactNoteMutations([save('A', 3, T(1), null), save('B', 3, T(2))])[0].fuel).toBeNull()
  })
  it('eigenes fuel der neueren (auch null) gewinnt', () => {
    expect(compactNoteMutations([save('A', 3, T(1), F), save('B', 3, T(2), F2)])[0].fuel).toEqual(F2)
    expect(compactNoteMutations([save('A', 3, T(1), F), save('B', 3, T(2), null)])[0].fuel).toBeNull()
  })
  it('Speichern nach Löschen: das gelöschte fuel lebt am Desktop nicht wieder auf', () => {
    const q = compactNoteMutations([save('A', 3, T(1), F), del(T(2)), save('B', 3, T(3))])
    expect(q).toHaveLength(1)
    const d = newDesktop(q, { '1': { text: 'A', rating: 3, saved_at: T(0), fuel: F } }, T(9))
    expect(d.notes['1'].fuel).toBeUndefined()
  })
  it('Löschen übernimmt nichts; ohne fuel in der Kette bleibt der Schlüssel weg', () => {
    expect('fuel' in compactNoteMutations([save('A', 3, T(1), F), del(T(2))])[0]).toBe(false)
    expect('fuel' in compactNoteMutations([save('A', 3, T(1)), save('B', 3, T(2))])[0]).toBe(false)
  })
  it('mergeNoteMutationQueue übernimmt fuel aus der Remote-Queue', () => {
    expect(mergeNoteMutationQueue([save('A', 3, T(1), F)], [save('B', 4, T(2))])[0]).toEqual(save('B', 4, T(2), F))
  })
  it('bereits verarbeitete Mutation überschreibt eine spätere Desktop-Änderung an fuel nicht', () => {
    const a = save('A', 3, T(1), F)
    appendPendingNoteMutation(a); markNoteMutationsPushed([a.ts])
    const edited: Notes = { '1': { text: 'A', rating: 3, saved_at: T(5), fuel: F2 } }
    appendPendingNoteMutation(save('B', 3, T(6)))
    const d = newDesktop(mergeNoteMutationQueue([], loadPendingNoteMutations()), edited, T(9))
    expect(d.notes['1']).toMatchObject({ text: 'B', fuel: F2 })
    // Speicher voll: Liste kommt unkompaktiert in den Merge
    const q = mergeNoteMutationQueue([], [{ ...a, pushed: true }, save('B', 3, T(6))])
    expect('fuel' in q[0]).toBe(false)
    expect('pushed' in q[0]).toBe(false)
  })
  it('gepusht, aber noch in der Remote-Queue: fuel kommt über den Merge mit', () => {
    const a = save('A', 3, T(1), F)
    appendPendingNoteMutation(a); markNoteMutationsPushed([a.ts])
    appendPendingNoteMutation(save('B', 3, T(6)))
    expect(mergeNoteMutationQueue([a], loadPendingNoteMutations())[0]).toEqual(save('B', 3, T(6), F))
  })
})

describe('resolvePendingNoteMutation', () => {
  const note = (o: Partial<SyncedNote>): { notes: Notes } =>
    ({ notes: { '1': { text: 'x', rating: 3, saved_at: T(0), ...o } } })
  const res = (m: NoteMutation, o: Partial<SyncedNote>) => resolvePendingNoteMutation(m, note(o))
  it('fuel wird verglichen', () => {
    expect(res(save('x', 3, T(1), F), { fuel: { ...F } })).toBe('applied')
    for (const other of [{ carbs_g: 0 }, { gut: 1 }, { dur_min: 121 }, { date: '2026-12-19' }]) {
      expect(res(save('x', 3, T(1), F), { fuel: { ...F, ...other } })).toBe('pending')
    }
    expect(res(save('x', 3, T(1), F), {})).toBe('pending')
    expect(res(save('x', 3, T(1), null), { fuel: F })).toBe('pending')
    expect(res(save('x', 3, T(1), null), {})).toBe('applied')
  })
  it('ohne Schlüssel oder mit ungültigem fuel zählt der Bestand nicht', () => {
    expect(res(save('x', 3, T(1)), { fuel: F })).toBe('applied')
    expect(res(save('x', 3, T(1), { ...F, gut: 9 }), { fuel: F })).toBe('applied')
  })
  it('fehlende Sterne: 0 entspricht null, nicht 1', () => {
    expect(res(save('x', 0, T(1)), { rating: null })).toBe('applied')
    expect(res(save('x', 1, T(1)), { rating: null })).toBe('pending')
    expect(res(save('x', 0, T(1)), { rating: 4 })).toBe('pending')
  })
  it('0 gegen 1: alter Desktop nach dem Anwenden erledigt, entfernter Stern vorher offen', () => {
    expect(res(save('x', 0, T(1)), { rating: 1, saved_at: T(5) })).toBe('applied')
    expect(res(save('x', 0, T(5)), { rating: 1, saved_at: T(1) })).toBe('pending')
  })
  it('offline gesetztes fuel geht nicht verloren, wenn ein anderes Gerät neuer ohne fuel eingereiht hat', () => {
    const mine = save('A', 3, T(1), F), other = save('B', 4, T(2))
    appendPendingNoteMutation(mine)
    const rest = reconcilePendingNoteMutations({ noteMutations: [other], notes: {} })
    expect(rest).toHaveLength(1)
    const q = mergeNoteMutationQueue([other], rest)
    expect(q).toEqual([{ ...other, fuel: F }])
    expect(reconcilePendingNoteMutations({ noteMutations: q, notes: {} })).toEqual([])
  })
})

describe('resolveNote', () => {
  const synced: SyncedNote = { text: 's', rating: null, saved_at: T(5), fuel: F }
  it('Desktop-Stand: rating null wird zu 0 Sternen, fuel kommt mit', () => {
    expect(resolveNote(null, synced)).toEqual({ text: 's', rating: 0, savedAt: T(5), fuel: F })
    expect(resolveNote({ text: 'l', rating: 2, savedAt: T(1) }, synced)!.fuel).toEqual(F)
  })
  it('neuere lokale Notiz ohne Schlüssel zeigt den Bestand, mit null die Löschung', () => {
    expect(resolveNote({ text: 'l', rating: 2, savedAt: T(6) }, synced)).toMatchObject({ text: 'l', fuel: F })
    expect(resolveNote({ text: 'l', rating: 2, savedAt: T(6), fuel: null }, synced)!.fuel).toBeNull()
  })
  it('ungültiges fuel wird ignoriert, die Notiz bleibt', () => {
    const r = resolveNote(null, { ...synced, fuel: { ...F, carbs_g: 501 } })!
    expect(r.text).toBe('s'); expect(r.fuel).toBeUndefined()
  })
})

describe('Kompatibilität PWA × Desktop', () => {
  const cases: [string, NoteMutation][] = [
    ['alte PWA mit Sternen', save('x', 4, T(1))], ['alte PWA ohne Sterne', save('x', 0, T(1))],
    ['neue PWA nur Verpflegung', save('', 0, T(1), F)], ['neue PWA alles', save('x', 5, T(1), F)],
    ['neue PWA löscht fuel', save('x', 0, T(1), null)], ['Löschen', del(T(1))],
  ]
  for (const [dn, desktop] of [['alter', oldDesktop], ['neuer', newDesktop]] as const) {
    for (const [mn, m] of cases) {
      it(`${mn} × ${dn} Desktop: nach einem Durchlauf ist nichts mehr zu senden`, () => {
        appendPendingNoteMutation(m)
        const q = mergeNoteMutationQueue([], loadPendingNoteMutations())
        markNoteMutationsPushed(q.map(x => x.ts))
        const before: Notes = { '1': { text: 'alt', rating: 2, saved_at: T(0), ...(desktop === newDesktop ? { fuel: F2 } : {}) } }
        expect(reconcilePendingNoteMutations(desktop(q, before, T(9)))).toEqual([])
        expect(loadPendingNoteMutations()).toEqual([])
      })
    }
  }
  it('Push-Bestätigung verloren, alter Desktop: höchstens ein weiterer Push', () => {
    const m = save('', 0, T(1), F)
    appendPendingNoteMutation(m)
    let s = oldDesktop([m], {}, T(9))
    const rest = reconcilePendingNoteMutations(s)
    expect(rest).toHaveLength(1)
    markNoteMutationsPushed([m.ts])
    s = oldDesktop(mergeNoteMutationQueue([], rest), s.notes, T(10))
    expect(reconcilePendingNoteMutations(s)).toEqual([])
  })
  it('alte PWA ändert den Text am neuen Desktop: fuel bleibt', () => {
    const d = newDesktop([save('neu', 3, T(1))], { '1': { text: 'x', rating: null, saved_at: T(0), fuel: F } }, T(9))
    expect(d.notes['1']).toMatchObject({ text: 'neu', fuel: F })
    expect(resolvePendingNoteMutation(save('neu', 3, T(1)), d)).toBe('applied')
  })
  it('Builder: Löschen trägt nie fuel', () => {
    expect('fuel' in buildDeleteNoteMutation(1)).toBe(false)
  })
})
