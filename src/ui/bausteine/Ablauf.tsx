// Inhalt: Ablaufgrafik einer Einheit (Breite = Anteil, Höhe und Farbe = Intensität).

import type { Segment } from '../../lib/einheitText'

const HOEHE = { 1: 30, 2: 46, 3: 62, 4: 76, 5: 100 }

export default function Ablauf({ segmente, klein }: { segmente: Segment[]; klein?: boolean }) {
  // Groß: Höhe nach dem stärksten Block, damit ein lockerer Lauf keinen Leerraum lässt.
  const max = klein ? 100 : Math.max(...segmente.map(s => HOEHE[s.zone]))
  return (
    <div className={klein ? 'mc-ablauf mc-ablauf-klein' : 'mc-ablauf'} style={klein ? undefined : { height: Math.max(28, Math.round(max * 0.96)) }} aria-hidden="true">
      {segmente.map((s, i) => <span key={i} className={`mc-z${s.zone}`} style={{ flexGrow: s.g, height: `${HOEHE[s.zone] / max * 100}%` }} />)}
    </div>
  )
}
