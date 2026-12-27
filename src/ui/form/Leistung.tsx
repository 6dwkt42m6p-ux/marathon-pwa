// Inhalt: Karte Leistung — Schwelle, Marathonzeit, Richtung und Test (plan.performance, sonst vorhandene Werte).

import Karte from '../bausteine/Karte'
import Kennzahl from '../bausteine/Kennzahl'
import { datum } from '../bausteine/format'
import { istDatum, marathonHeute, renntagsPrognose, tempoZeilen, type Performance, type Trend } from '../../lib/leistung'
import { formatPace } from '../../lib/vdot'
import { zahl } from '../../lib/einheitText'
import { useRunLabelsPending } from '../../lib/runLabels'
import { lang, uhr } from './texte'

const RICHTUNG: Record<Trend, { marke: string; satz: string }> = {
  gehalten: { marke: '→ gehalten', satz: 'Dein Training seitdem spricht für das gleiche Niveau.' },
  gestiegen: { marke: '↑ gestiegen', satz: 'Dein Training seitdem spricht für ein höheres Niveau.' },
  gesunken: { marke: '↓ gesunken', satz: 'Dein Training seitdem spricht für ein niedrigeres Niveau.' },
  unklar: { marke: 'unklar', satz: 'Für eine Richtung gibt es seitdem zu wenige passende Läufe.' },
}
const ART: Record<string, string> = {
  easy: 'Lockere Läufe', locker: 'Lockere Läufe', threshold: 'Schwellenblöcke', schwelle: 'Schwellenblöcke',
  interval: 'Intervalle', intervall: 'Intervalle', test: 'Test',
}
const tag = (iso: string, lang = false) => datum(new Date(`${iso}T00:00:00`), { day: 'numeric', month: lang ? 'long' : 'short' })

interface Props {
  performance: Performance | null
  vdot: number
  vdotSynchron: boolean
  standardwert: boolean
  /** Aus dem Plan bzw. den Testläufen, falls plan.performance fehlt. */
  naechsterTest: Date | null
  letzterTest: { datum: Date; vdot: number } | null
}

export default function Leistung({ performance: p, vdot, vdotSynchron, standardwert, naechsterTest, letzterTest }: Props) {
  const korrekturOffen = useRunLabelsPending()
  const schwelle = p ? formatPace(p.threshold_sec) : tempoZeilen(vdot)[2].wert
  const renntag = renntagsPrognose(p)
  // Ein Renntag in der Vergangenheit macht den Planwert ungültig, dann zählt der eigene heutige.
  const ausPlan = renntag || !p?.marathon_date ? p : null
  const marathon = ausPlan?.marathon_sec ?? marathonHeute(vdot)
  const bereich = ausPlan?.marathon_range_sec
  const test = p?.next_test
    ? (istDatum(p.next_test) ? `ab ${tag(p.next_test, true)}` : p.next_test)
    : naechsterTest ? datum(naechsterTest, { day: 'numeric', month: 'long' }) : null
  const anker = p?.anchor
  const unsicher = anker?.reliable === false
  const angaben = [unsicher && 'unsicher', anker?.vdot && `Formwert VDOT ${zahl(anker.vdot)}`].filter(Boolean).join(', ')
  const klammer = angaben && ` (${angaben})`
  return (
    <Karte>
      <div className="mc-titelzeile">
        <h2>Leistung</h2>
        {p?.trend && <span className="mc-chip">{RICHTUNG[p.trend].marke}</span>}
      </div>
      <div className="mc-paar">
        <Kennzahl wert={schwelle} name="Schwelle pro km"
          zusatz={p?.threshold_range_sec ? `Bereich ${formatPace(p.threshold_range_sec[0])} bis ${formatPace(p.threshold_range_sec[1])}` : undefined} />
        <Kennzahl wert={marathon == null ? '—' : uhr(marathon, false)} name={renntag ? 'Marathon am Renntag' : 'Marathon heute'}
          zusatz={bereich ? `Bereich ${uhr(bereich[0], false)} bis ${uhr(bereich[1], false)}` : undefined} />
      </div>
      <p>
        {anker?.date
          ? `Grundlage ist dein ${anker.source === 'test' || anker.source == null ? 'Test' : 'Wert'} vom ${tag(anker.date, true)}${klammer}. `
          : `Grundlage ist dein Formwert VDOT ${zahl(vdot)} (${standardwert ? 'Standardwert, bitte im Profil verbinden' : vdotSynchron ? 'vom Mac berechnet' : 'auf diesem Gerät eingestellt'}). `}
        {unsicher && 'Die Teststrecke wurde nicht erkannt, gerechnet ist mit dem ganzen Lauf. '}
        {p?.trend ? RICHTUNG[p.trend].satz : 'Die Richtung kommt mit dem nächsten Plan-Update.'}
        {p?.test_recommended && ' Ein Test wird empfohlen.'}
      </p>
      {p && korrekturOffen && <p className="mc-m">Deine letzten Korrekturen sind hier noch nicht eingerechnet. Das macht der Desktop beim nächsten Abgleich.</p>}
      <dl className="mc-zeilen">
        {p?.evidence.map((e, i) => (
          <div key={i}>
            <dt>{ART[e.kind] ?? (e.kind || 'Lauf')}, {tag(e.date)}</dt>
            <dd>{formatPace(e.pace_sec)}{e.hr != null && ` bei Puls ${Math.round(e.hr)}`}</dd>
          </div>
        ))}
        {!p && letzterTest && (
          <div><dt>Letzter Testlauf</dt><dd>{datum(letzterTest.datum)}, VDOT {zahl(letzterTest.vdot)}</dd></div>
        )}
        {renntag && <div><dt>{renntag.name ?? 'Marathon'}</dt><dd>{lang(new Date(`${renntag.datum}T00:00:00`))}</dd></div>}
        <div><dt>Nächster Test</dt><dd>{test ?? 'keiner im Plan'}</dd></div>
      </dl>
    </Karte>
  )
}
