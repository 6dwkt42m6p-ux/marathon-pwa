// Inhalt: „Stimmt nicht? Korrigieren“ — Art und Anzahl wählen, zurücknehmen, Stand der Übertragung.
// Regeln: speichert über syncActions.saveRunLabel; die Wirkung kommt über useRunLabels zurück.

import { useState } from 'react'
import Knopf from '../bausteine/Knopf'
import { saveRunLabel } from '../../lib/syncActions'
import { useRunLabelPending } from '../../lib/runLabels'
import {
  LABEL_COUNT_KINDS, LABEL_KINDS, LABEL_MAX_COUNT, LABEL_NAMES, type ActiveLabel, type LabelArt,
} from '../../lib/strava/labels'

interface Props {
  id: number
  korrektur: ActiveLabel | null
  /** Anzahl, mit der die Auswahl startet (gefunden oder geplant). */
  vorschlag: number | null
  /** Automatik ist unsicher: Auswahl gleich zeigen. */
  unsicher: boolean
}

export default function Korrektur({ id, korrektur, vorschlag, unsicher }: Props) {
  const [offen, setOffen] = useState<boolean | null>(null)
  const [art, setArt] = useState<LabelArt | null>(korrektur?.art ?? null)
  const [anzahl, setAnzahl] = useState<number | null>(korrektur?.anzahl ?? vorschlag)
  const [fehler, setFehler] = useState(false)
  const ausstehend = useRunLabelPending(id)
  const mitAnzahl = !!art && LABEL_COUNT_KINDS.includes(art)
  const zeigen = offen ?? (unsicher && !korrektur)

  async function speichern(neu: LabelArt | null) {
    setFehler(false)
    setOffen(false)
    if (!neu) { setArt(null); setAnzahl(vorschlag) }
    const { stored } = await saveRunLabel(id, neu, neu && mitAnzahl && anzahl ? anzahl : undefined)
    if (!stored) setFehler(true)
  }

  function oeffnen() {
    setArt(korrektur?.art ?? null)
    setAnzahl(korrektur?.anzahl ?? vorschlag)
    setOffen(true)
  }

  return (
    <div className="mc-korrektur">
      {!zeigen && (
        <div className="mc-links">
          <button type="button" onClick={oeffnen}>{korrektur ? 'Korrektur ändern' : 'Stimmt nicht? Korrigieren'}</button>
          {korrektur && <button type="button" onClick={() => speichern(null)}>Automatik verwenden</button>}
        </div>
      )}
      {zeigen && (
        <div className="mc-korrekturfeld" role="group" aria-label="Einheit korrigieren">
          <strong>Was bist du gelaufen?</strong>
          <div className="mc-wahl">
            {LABEL_KINDS.map(k => (
              <button key={k} type="button" aria-pressed={art === k} onClick={() => setArt(k)}>{LABEL_NAMES[k]}</button>
            ))}
          </div>
          {mitAnzahl && (
            <div className="mc-zaehler">
              <span>Anzahl der Belastungen<span className="mc-m">freiwillig</span></span>
              <button type="button" aria-label="Eine weniger" disabled={!anzahl} onClick={() => setAnzahl(n => n && n > 1 ? n - 1 : null)}>−</button>
              <span className="mc-n" aria-live="polite">{anzahl ?? '–'}</span>
              <button type="button" aria-label="Eine mehr" disabled={(anzahl ?? 0) >= LABEL_MAX_COUNT} onClick={() => setAnzahl(n => (n ?? 0) + 1)}>+</button>
            </div>
          )}
          <div className="mc-knoepfe">
            <Knopf zweit onClick={() => setOffen(false)}>{unsicher && !korrektur ? 'Später' : 'Abbrechen'}</Knopf>
            <Knopf disabled={!art} onClick={() => speichern(art)}>Speichern</Knopf>
          </div>
        </div>
      )}
      <div role="status" className="mc-m">
        {ausstehend && !fehler && 'Ausstehend: gilt auf diesem Gerät schon, der Desktop übernimmt es beim nächsten Abgleich.'}
      </div>
      {fehler && <div role="alert" className="mc-hinweis">Nicht gespeichert, der Speicher auf diesem Gerät ist voll.</div>}
    </div>
  )
}
