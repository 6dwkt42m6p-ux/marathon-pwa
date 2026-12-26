// Inhalt: Karte mit optionaler Überschrift.

import type { ReactNode } from 'react'

export default function Karte({ titel, children }: { titel?: string; children: ReactNode }) {
  return (
    <section className="mc-karte">
      {titel && <h2>{titel}</h2>}
      {children}
    </section>
  )
}
