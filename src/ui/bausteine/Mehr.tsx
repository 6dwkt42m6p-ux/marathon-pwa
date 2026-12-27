// Inhalt: Aufklappbarer Zusatz einer Karte; Inhalt entsteht erst beim Öffnen.

import { useState, type ReactNode } from 'react'

export default function Mehr({ text = 'Mehr dazu', children }: { text?: string; children: ReactNode }) {
  const [offen, setOffen] = useState(false)
  return (
    <div className="mc-mehr">
      <button type="button" className="mc-link" aria-expanded={offen} onClick={() => setOffen(!offen)}>
        {offen ? 'Weniger' : text}
      </button>
      {offen && <div className="mc-mehr-inhalt">{children}</div>}
    </div>
  )
}
