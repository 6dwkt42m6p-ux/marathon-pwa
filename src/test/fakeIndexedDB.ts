// Kleiner IndexedDB-Ersatz für jsdom: ein Objektspeicher je Name, get/put/delete (auch Bereich {von, bis})/getAllKeys, Ergebnisse asynchron.
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface FakeIDB { laeden: Map<string, Map<string, unknown>>; fehlerBeim: 'open' | 'put' | null; haengt: boolean; indexedDB: IDBFactory }

export function fakeIndexedDB(): FakeIDB {
  const f: FakeIDB = { laeden: new Map(), fehlerBeim: null, haengt: false, indexedDB: null as any }
  const spaeter = (tu: () => void) => queueMicrotask(tu)
  const db = {
    objectStoreNames: { contains: (n: string) => f.laeden.has(n) },
    createObjectStore: (n: string) => { f.laeden.set(n, new Map()) },
    close() {},
    transaction(name: string) {
      const tx: any = { error: null }
      const laden = f.laeden.get(name)!
      const anfrage = (tu: () => unknown, art = '') => {
        const r: any = {}
        spaeter(() => {
          if (art === 'put' && f.fehlerBeim === 'put') { tx.error = new Error('QuotaExceededError'); tx.onabort?.(); return }
          r.result = tu()
          r.onsuccess?.()
          spaeter(() => tx.oncomplete?.())
        })
        return r
      }
      tx.objectStore = () => ({
        get: (k: string) => anfrage(() => structuredClone(laden.get(k))),
        put: (v: unknown, k: string) => { const kopie = structuredClone(v); return anfrage(() => { laden.set(k, kopie) }, 'put') },
        delete: (k: string | { von: string; bis: string }) => anfrage(() => {
          for (const x of [...laden.keys()]) if (typeof k === 'string' ? x === k : x >= k.von && x <= k.bis) laden.delete(x)
        }),
        getAllKeys: () => anfrage(() => [...laden.keys()]),
      })
      return tx
    },
  }
  f.indexedDB = {
    open() {
      const r: any = { result: db }
      spaeter(() => {
        if (f.haengt) return
        if (f.fehlerBeim === 'open') { r.error = new Error('kaputt'); r.onerror?.(); return }
        r.onupgradeneeded?.()
        r.onsuccess?.()
      })
      return r
    },
  } as any
  return f
}
