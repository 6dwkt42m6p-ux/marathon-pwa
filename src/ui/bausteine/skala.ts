// Inhalt: Runde Achsenwerte für die Diagramme (reine Darstellung).

/** `schritte`: erlaubte Schrittweiten (z. B. Sekunden), sonst runde Dezimalwerte. */
export function skala(min: number, max: number, schritte?: readonly number[]) {
  const spanne = max - min || Math.abs(max) * 0.1 || 1
  const roh = spanne / 2
  const zehner = 10 ** Math.floor(Math.log10(roh))
  const schritt = schritte?.find(s => s >= roh) ?? [1, 2, 2.5, 5, 10].map(f => f * zehner).find(s => s >= roh)!
  const unten = Math.floor(min / schritt) * schritt
  const oben = Math.max(unten + schritt, Math.ceil(max / schritt) * schritt)
  const marken = Array.from({ length: Math.round((oben - unten) / schritt) + 1 }, (_, i) => Math.round((unten + i * schritt) * 1e6) / 1e6)
  return { unten, oben, marken }
}
