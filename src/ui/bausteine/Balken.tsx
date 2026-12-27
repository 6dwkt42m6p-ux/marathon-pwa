// Inhalt: Balkendiagramm; Fläche = Ist, Rahmen = Soll. Ablesen wie bei Linie.

import { useAuswahl } from './useAuswahl'
import { skala } from './skala'

export interface Saeule {
  wert: number
  soll?: number | null
  achse: string
  text: string
}

interface Props { name: string; saeulen: Saeule[]; format: (wert: number) => string; leer: string }

export default function Balken(props: Props) {
  if (!props.saeulen.some(s => s.wert > 0 || (s.soll ?? 0) > 0)) return <p className="mc-m">{props.leer}</p>
  return <Diagramm {...props} />
}

function Diagramm({ name, saeulen, format }: Props) {
  const n = saeulen.length
  const { index, griff } = useAuswahl(n, 'felder')
  const { oben, marken } = skala(0, Math.max(...saeulen.map(s => Math.max(s.wert, s.soll ?? 0))))
  const hoehe = (w: number) => `${w / oben * 100}%`
  const achse = [...new Set([0, Math.floor((n - 1) / 2), n - 1])]
  return (
    <div className="mc-diagramm">
      <div className="mc-flaeche" aria-label={name} aria-valuetext={saeulen[index].text} {...griff}>
        <div className="mc-plot">
          {marken.map(m => <div key={m} className="mc-raster" style={{ top: `${100 - m / oben * 100}%` }}><span>{format(m)}</span></div>)}
          <div className="mc-zeichnung mc-saeulen">
            {saeulen.map((s, i) => (
              <span key={i} className={i === index ? 'gewaehlt' : undefined}>
                {s.soll != null && <b style={{ height: hoehe(s.soll) }} />}
                {s.wert > 0 && <i style={{ height: hoehe(s.wert) }} />}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mc-achse" aria-hidden="true">{achse.map(i => <span key={i}>{saeulen[i].achse}</span>)}</div>
      <div className="mc-ablesen" aria-hidden="true">{saeulen[index].text}</div>
    </div>
  )
}
