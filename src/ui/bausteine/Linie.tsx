// Inhalt: Liniendiagramm (SVG) mit beschrifteten Achsen; Wert per Tippen, Überfahren oder Pfeiltasten.

import { useAuswahl } from './useAuswahl'
import { skala } from './skala'

export interface Punkt {
  wert: number
  achse: string   // Beschriftung an der x-Achse
  text: string    // Ablesezeile und Textalternative
}

interface Props {
  name: string
  punkte: Punkt[]
  format: (wert: number) => string
  /** Kleinere Werte oben (Pace). */
  umgekehrt?: boolean
  /** Erlaubte Schrittweiten der Achse, siehe skala. */
  schritte?: readonly number[]
  leer: string
}

export default function Linie(props: Props) {
  if (props.punkte.length < 2) return <p className="mc-m">{props.leer}</p>
  return <Diagramm {...props} />
}

function Diagramm({ name, punkte, format, umgekehrt, schritte }: Props) {
  const n = punkte.length
  const { index, griff } = useAuswahl(n, 'punkte')
  const { unten, oben, marken } = skala(Math.min(...punkte.map(p => p.wert)), Math.max(...punkte.map(p => p.wert)), schritte)
  const x = (i: number) => i / (n - 1) * 100
  const y = (w: number) => { const a = (w - unten) / (oben - unten) * 100; return umgekehrt ? a : 100 - a }
  const achse = [...new Set([0, Math.floor((n - 1) / 2), n - 1])]
  return (
    <div className="mc-diagramm">
      <div className="mc-flaeche" aria-label={name} aria-valuetext={punkte[index].text} {...griff}>
        <div className="mc-plot">
          {marken.map(m => <div key={m} className="mc-raster" style={{ top: `${y(m)}%` }}><span>{format(m)}</span></div>)}
          <div className="mc-zeichnung">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={punkte.map((p, i) => `${x(i)},${y(p.wert)}`).join(' ')} vectorEffect="non-scaling-stroke" />
            </svg>
            <i style={{ left: `${x(index)}%`, top: `${y(punkte[index].wert)}%` }} />
          </div>
        </div>
      </div>
      <div className="mc-achse" aria-hidden="true">{achse.map(i => <span key={i}>{punkte[i].achse}</span>)}</div>
      <div className="mc-ablesen" aria-hidden="true">{punkte[index].text}</div>
    </div>
  )
}
