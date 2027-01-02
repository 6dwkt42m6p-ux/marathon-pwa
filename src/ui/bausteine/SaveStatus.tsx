// Inhalt: Speicherstatus der Wochen-Tausche (T-335) samt „Erneut senden“.

import { useSyncExternalStore } from 'react'
import Knopf from './Knopf'
import { pendingWeekOverrideMaps, subscribeWeekState } from '../../lib/storage'
import { weekSaveStatus } from '../../lib/syncActions'

// T-335: Speicherstatus der Wochen-Tausche — Push-Ausgang plus offener Marker.
export default function SaveStatus({ weekKey, onRetry }: { weekKey: string; onRetry: (map: Record<string, string>) => void }) {
  const save    = useSyncExternalStore(subscribeWeekState, () => weekSaveStatus(weekKey))
  const pending = useSyncExternalStore(subscribeWeekState, () => !!pendingWeekOverrideMaps()[weekKey])
  // Lokal nicht gespeichert und nicht übertragen: ein Marker gehört dann zu einem früheren Stand.
  const lost    = !!save && !save.stored && (save.state === 'failed' || save.state === 'noToken')
  let text = ''
  let retry = false
  if (save?.state === 'saving') text = 'Speichert …'
  else if (lost) {
    text = pending
      ? 'Nicht gespeichert, nachgeholt wird nur der frühere Stand'
      : 'Nicht gespeichert, der Tausch wird nicht automatisch nachgeholt'
    retry = true
  } else if (pending && !(save?.state === 'saved' && !save.stored)) {
    text = save?.state === 'noToken'
      ? 'Nicht übertragen: ohne GitHub-Token (Profil) bleibt der Tausch nur auf diesem Gerät'
      : save?.access
        ? 'Übertragung ausstehend: GitHub-Zugriff im Profil prüfen'
        : 'Übertragung ausstehend, wird automatisch nachgeholt'
    retry = true
  } else if (save) text = 'Gespeichert'  // auch wenn erst ein Flush übertragen hat

  // Gewünschter Stand: pendende lokale Map, sonst der letzte Versuch — nie ein {} als Ersatz.
  function resend() {
    const map = lost ? save.map : pendingWeekOverrideMaps()[weekKey]?.map ?? save?.map
    if (map) onRetry(map)
  }

  const error = retry ? save?.error : null
  return (
    <div role="status" className={retry ? 'mc-warnung' : 'mc-m'}>
      {text}{error && ` (${error})`}
      {retry && <Knopf zweit onClick={resend}>Erneut senden</Knopf>}
    </div>
  )
}
