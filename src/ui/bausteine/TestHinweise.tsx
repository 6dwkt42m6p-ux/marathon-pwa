// Inhalt: Hinweise, wenn vor einem Testlauf eine lange oder harte Einheit liegt (T-355); Regel in testVortagHinweise.

import { testVortagHinweise, type Woche } from '../../lib/planAnsicht'

export default function TestHinweise({ wochen, montag }: { wochen: Woche[]; montag: string }) {
  const i = wochen.findIndex(w => w.montag === montag)
  const nachbarn = wochen.slice(Math.max(0, i - 1), i + 2).flatMap(w => w.plan ? [w.plan] : [])
  return testVortagHinweise(nachbarn, montag).map(text => <div key={text} className="mc-hinweis" role="status">{text}</div>)
}
