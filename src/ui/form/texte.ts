// Inhalt: Zeit- und Datumsschreibweisen im Bereich Form.

import { datum } from '../bausteine/format'

/** 11517 → '3:11:57' bzw. ohne Sekunden '3:12'. */
export function uhr(sek: number, mitSekunden = true) {
  const s = mitSekunden ? Math.round(sek) : Math.round(sek / 60) * 60
  const hm = `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}`
  return mitSekunden ? `${hm}:${String(s % 60).padStart(2, '0')}` : hm
}

export const kurz = (d: Date) => datum(d, { day: 'numeric', month: 'numeric' })
export const lang = (d: Date) => datum(d, { day: 'numeric', month: 'long', year: 'numeric' })
export const komma = (x: number, stellen: number) => x.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })
export const vorzeichen = (x: number, stellen = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${komma(Math.abs(x), stellen)}`
