// Inhalt: Holt das Detailfeld der Woche ins Bild, wenn es mangels Breite unter den Spalten steht (T-365).
// Regel: Steht es daneben, nie scrollen, sonst verschwindet der Seitentitel.

import { useEffect } from 'react'

/** `platz`: Behälter des Felds neben der Woche; `offen`: Schlüssel der offenen Einheit, sonst undefined. */
export function useFeldInSicht(platz: HTMLElement | null, offen: string | undefined) {
  useEffect(() => {
    if (!platz || !offen) return
    const darunter = () => platz.offsetTop > ((platz.previousElementSibling as HTMLElement | null)?.offsetTop ?? 0)
    let geholt = darunter()
    if (geholt) platz.scrollIntoView?.({ block: 'start' })
    const groesse = () => {
      if (!geholt || darunter()) return
      geholt = false
      const rolle = platz.closest('.mc-rolle')
      if (rolle) rolle.scrollTop = 0
    }
    window.addEventListener('resize', groesse)
    return () => window.removeEventListener('resize', groesse)
  }, [platz, offen])
}
