// Inhalt: Speicherstatus der Wochen-Tausche (T-335), geteilt von alter und neuer Ansicht.

import { useSyncExternalStore } from 'react'
import { pendingWeekOverrideMaps, subscribeWeekState } from '../lib/storage'
import { weekSaveStatus } from '../lib/syncActions'

// T-335: Speicherstatus der Wochen-Tausche — Push-Ausgang plus offener Marker.
// `schlicht`: ohne Zeichen vor dem Text (neue Ansicht).
export default function SaveStatus({ weekKey, onRetry, schlicht }: { weekKey: string; onRetry: (map: Record<string, string>) => void; schlicht?: boolean }) {
  const save    = useSyncExternalStore(subscribeWeekState, () => weekSaveStatus(weekKey))
  const pending = useSyncExternalStore(subscribeWeekState, () => !!pendingWeekOverrideMaps()[weekKey])
  // Lokal nicht gespeichert und nicht übertragen: ein Marker gehört dann zu einem früheren Stand.
  const lost    = !!save && !save.stored && (save.state === 'failed' || save.state === 'noToken')
  let text = ''
  let retry = false
  if (save?.state === 'saving') text = 'Speichert …'
  else if (lost) {
    text = pending
      ? '⚠️ Nicht gespeichert, nachgeholt wird nur der frühere Stand'
      : '⚠️ Nicht gespeichert, der Tausch wird nicht automatisch nachgeholt'
    retry = true
  } else if (pending && !(save?.state === 'saved' && !save.stored)) {
    text = save?.state === 'noToken'
      ? '⚠️ Nicht übertragen: ohne GitHub-Token (Einstellungen) bleibt der Tausch nur auf diesem Gerät'
      : save?.access
        ? '⚠️ Übertragung ausstehend: GitHub-Zugriff in den Einstellungen prüfen'
        : '⚠️ Übertragung ausstehend, wird automatisch nachgeholt'
    retry = true
  } else if (save) text = '✓ Gespeichert'  // auch wenn erst ein Flush übertragen hat

  // Gewünschter Stand: pendende lokale Map, sonst der letzte Versuch — nie ein {} als Ersatz.
  function resend() {
    const map = lost ? save.map : pendingWeekOverrideMaps()[weekKey]?.map ?? save?.map
    if (map) onRetry(map)
  }

  const error = retry ? save?.error : null
  return (
    <div role="status" style={{ fontSize: '12px', color: retry ? '#FF9800' : 'var(--text-2)' }}>
      {schlicht ? text.replace(/^(⚠️|✓) /, '') : text}{error && ` (${error})`}
      {retry && (
        <button
          className="btn-small"
          onClick={resend}
          style={{ fontSize: '11px', padding: '3px 8px', marginLeft: '8px' }}
        >
          Erneut senden
        </button>
      )}
    </div>
  )
}
