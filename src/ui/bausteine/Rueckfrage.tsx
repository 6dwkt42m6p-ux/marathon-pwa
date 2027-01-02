// Inhalt: Zweitknopf mit Rückfrage vor einer Aktion, die Daten vom Gerät entfernt; daneben weitere Knöpfe.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Knopf from './Knopf'

export default function Rueckfrage({ knopf, frage, ja, onJa, children }:
  { knopf: string; frage: string; ja: string; onJa: () => void; children?: ReactNode }) {
  const [offen, setOffen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const warOffen = useRef(false)
  // Der getippte Knopf verschwindet: Fokus auf den jeweils ersten (Abbrechen bzw. wieder der Auslöser).
  useEffect(() => {
    if (offen || warOffen.current) box.current?.querySelector('button')?.focus()
    warOffen.current = offen
  }, [offen])
  if (!offen) return <div className="mc-knoepfe" ref={box}><Knopf zweit onClick={() => setOffen(true)}>{knopf}</Knopf>{children}</div>
  return (
    <div className="mc-rueckfrage" role="group" aria-label={frage} onKeyDown={x => { if (x.key === 'Escape') setOffen(false) }}>
      <p>{frage}</p>
      <div className="mc-knoepfe" ref={box}>
        <Knopf zweit onClick={() => setOffen(false)}>Abbrechen</Knopf>
        <Knopf onClick={() => { setOffen(false); onJa() }}>{ja}</Knopf>
      </div>
    </div>
  )
}
