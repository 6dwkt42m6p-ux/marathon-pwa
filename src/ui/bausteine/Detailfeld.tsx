// Inhalt: Detail einer Einheit — unter 900 px Blatt von unten (Dialog), darüber festes Feld neben der Liste.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useMedia, AB_BREIT } from '../shell/useMedia'
import Icon from './Icon'

interface Props {
  titel: string
  unter?: string
  onZu: () => void
  children: ReactNode
}

const FOKUSSIERBAR = 'button:not(:disabled), a[href], input, select, textarea, [tabindex="0"]'

export default function Detailfeld({ titel, unter, onZu, children }: Props) {
  const breit = useMedia(AB_BREIT)
  const feld = useRef<HTMLDivElement>(null)
  // Das Blatt hängt am Rahmen: im Scrollbereich deckte die Leiste auf dem iPhone sein Ende zu (T-365).
  const [rahmen] = useState(() => document.querySelector('.mc'))

  useEffect(() => {
    const davor = document.activeElement as HTMLElement | null
    // Das Feld steht schon im Bild; Mitscrollen würde Kopf und Filter wegschieben.
    feld.current?.focus({ preventScroll: true })
    return () => davor?.focus?.()
  }, [])

  function taste(e: KeyboardEvent) {
    if (e.key === 'Escape') { onZu(); return }
    if (e.key !== 'Tab' || breit || !feld.current) return
    const ziele = feld.current.querySelectorAll<HTMLElement>(FOKUSSIERBAR)
    const erstes = ziele[0]
    const letztes = ziele[ziele.length - 1]
    if (e.shiftKey && (document.activeElement === erstes || document.activeElement === feld.current)) {
      e.preventDefault(); letztes?.focus()
    } else if (!e.shiftKey && document.activeElement === letztes) {
      e.preventDefault(); erstes?.focus()
    }
  }

  const inhalt = (
    <>
      {!breit && <div className="mc-schleier" onClick={onZu} />}
      <div ref={feld} className={breit ? 'mc-feld' : 'mc-blatt'} role={breit ? 'region' : 'dialog'}
        aria-modal={breit ? undefined : true} aria-label={titel} tabIndex={-1} onKeyDown={taste}>
        <div className="mc-feld-kopf">
          <div>
            {unter && <div className="mc-m">{unter}</div>}
            <h2>{titel}</h2>
          </div>
          <button type="button" className="mc-rund" onClick={onZu} aria-label="Schließen"><Icon name="zu" /></button>
        </div>
        {children}
      </div>
    </>
  )
  return !breit && rahmen ? createPortal(inhalt, rahmen) : inhalt
}
