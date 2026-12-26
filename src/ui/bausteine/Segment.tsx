// Inhalt: Segment-Umschalter.

interface Props<T extends string> {
  label: string
  optionen: readonly { wert: T; text: string }[]
  wert: T
  onWahl: (wert: T) => void
}

export default function Segment<T extends string>({ label, optionen, wert, onWahl }: Props<T>) {
  return (
    <div className="mc-segment" role="group" aria-label={label}>
      {optionen.map(o => (
        <button key={o.wert} type="button" aria-pressed={o.wert === wert} onClick={() => onWahl(o.wert)}>{o.text}</button>
      ))}
    </div>
  )
}
