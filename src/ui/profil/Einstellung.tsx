// Inhalt: Eine Zeile der Einstellungen (T-351): Titel, Stand, Rückmeldung vom Mac, Formular auf „Ändern“.
// Regeln: Senden über lib/syncActions; Ausstehend/Abgelehnt nur aus lib/appSettings (statusOf).

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { statusOf, useAppSettings, type Status, type Werte } from '../../lib/appSettings'
import { saveAppSettings } from '../../lib/syncActions'

interface Props {
  titel: string
  kurz: string
  /** Schlüssel, deren Rückmeldung hier erscheint. */
  keys: readonly string[]
  children: (speichere: (changes: Werte) => void, zu: () => void) => ReactNode
}

export function StatusText({ status }: { status: Status }) {
  if (!status) return null
  if (status.art === 'abgelehnt') return <div role="alert" className="mc-abgelehnt">Nicht übernommen. {status.grund}</div>
  return (
    <div role="status" className="mc-m">
      {status.art === 'gesendet' ? 'Ausstehend. Dein Mac übernimmt die Änderung und berechnet den Plan, sobald er an ist.'
        : 'Noch nicht gesendet. Das wird beim nächsten Abgleich nachgeholt.'}
    </div>
  )
}

export default function Einstellung({ titel, kurz, keys, children }: Props) {
  const [offen, setOffen] = useState(false)
  const status = statusOf(keys, useAppSettings())
  const [voll, setVoll] = useState(false)
  const knopf = useRef<HTMLButtonElement>(null)
  const warOffen = useRef(false)

  // Mit dem Formular verschwindet das fokussierte Element: zurück auf „Ändern“.
  useEffect(() => {
    if (warOffen.current && !offen) knopf.current?.focus({ preventScroll: true })
    warOffen.current = offen
  }, [offen])

  const zu = () => setOffen(false)
  const speichere = (changes: Werte) => {
    setVoll(false)
    setOffen(false)
    if (Object.keys(changes).length) void saveAppSettings(changes).then(r => setVoll(!r.stored))
  }
  return (
    <div className="mc-einstellung">
      <div className="mc-einstellung-kopf">
        <div>
          <h3>{titel}</h3>
          <div className="mc-m">{kurz}</div>
        </div>
        {!offen && <button type="button" className="mc-link" ref={knopf} aria-label={`${titel} ändern`} onClick={() => setOffen(true)}>Ändern</button>}
      </div>
      <StatusText status={status} />
      {voll && <div role="alert" className="mc-abgelehnt">Nicht gespeichert, der Speicher auf diesem Gerät ist voll.</div>}
      {offen && children(speichere, zu)}
    </div>
  )
}
