// Inhalt: Schlüssel-Wert-Ablage in IndexedDB für große Daten; localStorage ist auf dem iPhone auf rund 5 MB begrenzt.
// Einstieg: liesAblage, schreibeAblage, loescheAblage, schluesselAblage, loescheAblageBereich (alle Promise, Schreiben gilt erst nach `complete`).
// Regeln: importiert keine andere lib-Datei. Fehlende oder hängende Datenbank lehnt ab, blockiert aber nie:
//   Aufrufer behandeln die Ablage als verzichtbar.

const DB_NAME = 'marathon-coach'
const DB_VERSION = 1
const LADEN = 'ablage'
const FRIST_MS = 3_000   // Safari lässt open() nach Hintergrundphasen gelegentlich hängen

let _db: Promise<IDBDatabase> | null = null

function mitFrist<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((ok, nein) => {
    const uhr = setTimeout(() => nein(new Error('Gerätespeicher antwortet nicht')), FRIST_MS)
    p.then(ok, nein).finally(() => clearTimeout(uhr))
  })
}

function oeffne(): Promise<IDBDatabase> {
  if (_db) return _db
  const db = mitFrist(new Promise<IDBDatabase>((ok, nein) => {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB fehlt')
    const r = indexedDB.open(DB_NAME, DB_VERSION)
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(LADEN)) r.result.createObjectStore(LADEN)
    }
    r.onsuccess = () => {
      const vergiss = () => { if (_db === db) _db = null }
      r.result.onclose = vergiss
      r.result.onversionchange = () => { r.result.close(); vergiss() }
      ok(r.result)
    }
    r.onerror = () => nein(r.error)
  }))
  _db = db
  db.catch(() => { if (_db === db) _db = null })
  return db
}

async function vorgang<T>(modus: IDBTransactionMode, tu: (s: IDBObjectStore) => IDBRequest, nochmal = true): Promise<T> {
  const offen = oeffne()
  const db = await offen
  let tx: IDBTransaction
  try { tx = db.transaction(LADEN, modus) } catch (e) {
    // iOS trennt die Verbindung im Hintergrund; einmal neu öffnen.
    if (_db === offen) _db = null
    if (nochmal) return vorgang(modus, tu, false)
    throw e
  }
  return mitFrist(new Promise<T>((ok, nein) => {
    const r = tu(tx.objectStore(LADEN))
    tx.oncomplete = () => ok(r.result as T)
    tx.onerror = tx.onabort = () => nein(tx.error ?? new Error('Ablage abgebrochen'))
  }))
}

export const liesAblage = (key: string): Promise<unknown> => vorgang('readonly', s => s.get(key))
export const schreibeAblage = (key: string, wert: unknown): Promise<void> => vorgang('readwrite', s => s.put(wert, key))
export const loescheAblage = (key: string): Promise<void> => vorgang('readwrite', s => s.delete(key))
export const schluesselAblage = (): Promise<string[]> => vorgang('readonly', s => s.getAllKeys())
/** Alles mit diesem Anfang in einem Zug löschen. */
export const loescheAblageBereich = (anfang: string): Promise<void> =>
  vorgang('readwrite', s => s.delete(IDBKeyRange.bound(anfang, `${anfang}\uffff`)))
