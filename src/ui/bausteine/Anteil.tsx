// Inhalt: Anteilsbalken (waagrecht gestapelt); die Zahlen stehen immer auch als Text daneben.

export interface Teil { name: string; wert: number; farbe: string }

export default function Anteil({ name, teile }: { name: string; teile: Teil[] }) {
  const summe = teile.reduce((s, t) => s + t.wert, 0)
  if (!(summe > 0)) return null
  return (
    <div className="mc-anteil" role="img"
      aria-label={`${name}: ${teile.map(t => `${t.name} ${Math.round(t.wert / summe * 100)} %`).join(', ')}`}>
      {teile.filter(t => t.wert > 0).map(t => <span key={t.name} className={t.farbe} style={{ flexGrow: t.wert }} />)}
    </div>
  )
}
