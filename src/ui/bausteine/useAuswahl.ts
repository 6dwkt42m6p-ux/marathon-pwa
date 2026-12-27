// Inhalt: Gewählter Punkt eines Diagramms — Tippen, Überfahren, Pfeiltasten; Standard ist der letzte.

import { useState, type KeyboardEvent, type PointerEvent } from 'react'

export function useAuswahl(n: number, lage: 'punkte' | 'felder') {
  const [gewaehlt, setGewaehlt] = useState<number | null>(null)
  const index = Math.min(n - 1, Math.max(0, gewaehlt ?? n - 1))

  function zeiger(e: PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    if (!r.width) return
    const x = (e.clientX - r.left) / r.width
    setGewaehlt(lage === 'punkte' ? Math.round(x * (n - 1)) : Math.floor(x * n))
  }
  function taste(e: KeyboardEvent) {
    const ziel = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: n - 1 }[e.key]
    if (ziel === undefined) return
    e.preventDefault()
    setGewaehlt(ziel)
  }
  return { index, griff: { onPointerDown: zeiger, onPointerMove: zeiger, onKeyDown: taste, tabIndex: 0, role: 'slider', 'aria-valuemin': 1, 'aria-valuemax': n, 'aria-valuenow': index + 1 } }
}
