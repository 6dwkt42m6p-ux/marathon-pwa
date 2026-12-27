// Inhalt: Hash-Adressen der neuen Ansicht (#/plan/2026-W52[.So-0], #/plan/uebersicht, #/einheiten/<id>, #/form/tempo|prognose, #/profil).
// Einstieg: parseHash, buildHash, isoWoche.

export type Bereich = 'heute' | 'plan' | 'einheiten' | 'form' | 'profil'
export interface Route { bereich: Bereich; detail?: string }

const DETAIL: Record<Bereich, RegExp | null> = {
  heute: null,
  plan: /^(uebersicht|\d{4}-W\d{2}(\.(Mo|Di|Mi|Do|Fr|Sa|So)-\d)?)$/,
  einheiten: /^\d+$/,
  form: /^(tempo|prognose)$/,
  profil: null,
}

export function parseHash(hash: string): Route {
  const [, name = '', detail = ''] = /^#\/([a-z]+)(?:\/([^/]+))?$/.exec(hash) ?? []
  if (!(name in DETAIL)) return { bereich: 'heute' }
  const bereich = name as Bereich
  return DETAIL[bereich]?.test(detail) ? { bereich, detail } : { bereich }
}

export function buildHash({ bereich, detail }: Route): string {
  return detail ? `#/${bereich}/${detail}` : `#/${bereich}`
}

/** '2026-12-21' (Montag) → '2026-W52'. Nur Adress-Schreibweise, UTC gegen Zeitumstellung. */
export function isoWoche(montag: string): string {
  const donnerstag = new Date(`${montag}T00:00:00Z`)
  donnerstag.setUTCDate(donnerstag.getUTCDate() + 3)
  const jahr = donnerstag.getUTCFullYear()
  const nr = 1 + Math.floor((donnerstag.getTime() - Date.UTC(jahr, 0, 1)) / (7 * 86_400_000))
  return `${jahr}-W${String(nr).padStart(2, '0')}`
}
