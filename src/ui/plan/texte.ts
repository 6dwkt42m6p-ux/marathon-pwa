// Inhalt: Titel und Werte einer Plan-Zeile (Geplantes und Gelaufenes zusammen).

import { istWert, istZusatz, SPORT } from '../bausteine/format'
import { einheitMass, einheitTitel, klartext, zahl } from '../../lib/einheitText'
import type { Eintrag } from '../../lib/planAnsicht'

export function zeilenTexte(e: Eintrag, mitPlan: boolean) {
  const s = e.session
  const a = e.akt
  const titel = s ? einheitTitel(s) : SPORT[a!.actType]
  if (a) {
    const plan = s ? `Plan ${einheitMass(s)}` : mitPlan ? 'zusätzlich' : ''
    return { titel, unter: istZusatz(a), gross: istWert(a), klein: plan }
  }
  const klein = e.status === 'ausgefallen' ? 'ausgefallen'
    : e.status === 'optional' ? 'nicht gelaufen'
    : s!.original_tag && s!.original_tag !== e.tag ? 'verschoben'
    : s!.km !== null ? s!.dauer : ''
  return { titel, unter: klartext(s!.vorgabe), gross: s!.km !== null ? `${zahl(s!.km)} km` : s!.dauer, klein }
}
