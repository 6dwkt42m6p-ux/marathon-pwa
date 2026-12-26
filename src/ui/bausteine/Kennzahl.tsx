// Inhalt: Große Zahl mit Name und Zusatz.

export default function Kennzahl({ wert, name, zusatz }: { wert: string; name: string; zusatz?: string }) {
  return (
    <div className="mc-kennzahl">
      <div className="mc-n">{wert}</div>
      <div className="mc-kennzahl-name">{name}</div>
      {zusatz && <div className="mc-m">{zusatz}</div>}
    </div>
  )
}
