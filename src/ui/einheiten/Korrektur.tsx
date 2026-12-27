// Inhalt: „Stimmt nicht? Korrigieren“ — Art, Anzahl und Länge wählen, Blöcke entfernen, zurücknehmen, Stand der Übertragung.
// Regeln: speichert über syncActions.saveRunLabel; die Wirkung kommt über useRunLabels zurück.

import { useEffect, useRef, useState } from 'react'
import Knopf from '../bausteine/Knopf'
import { saveRunLabel } from '../../lib/syncActions'
import { useRunLabelPending } from '../../lib/runLabels'
import {
  LABEL_COUNT_KINDS, LABEL_KINDS, LABEL_LENGTH_LIMITS, LABEL_MAX_COUNT, LABEL_NAMES,
  type ActiveLabel, type LabelArt, type OhneBlock,
} from '../../lib/strava/labels'

interface Props {
  id: number
  korrektur: ActiveLabel | null
  /** Vorgeschlagene Anzahl (gefunden oder geplant); zählt erst, wenn der Nutzer sie übernimmt oder ändert. */
  vorschlag: number | null
  /** Erkannte und schon entfernte Blöcke. */
  bloecke: OhneBlock[]
  /** Automatik ist unsicher: Auswahl gleich zeigen. */
  unsicher: boolean
}

type Einheit = 'laenge_m' | 'laenge_s'
const uhrzeit = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const gleich = (a: OhneBlock, b: OhneBlock) => a.start === b.start && a.dauer === b.dauer

/** Vorbelegung der Felder aus einer Korrektur. */
const laengeAus = (k: ActiveLabel | null) => ({
  einheit: (k?.laenge_s ? 'laenge_s' : 'laenge_m') as Einheit, meter: String(k?.laenge_m ?? ''),
  min: k?.laenge_s ? String(Math.floor(k.laenge_s / 60)) : '', sek: k?.laenge_s ? String(k.laenge_s % 60) : '',
})

export default function Korrektur({ id, korrektur, vorschlag, bloecke, unsicher }: Props) {
  const [offen, setOffen] = useState<boolean | null>(null)
  const [art, setArt] = useState<LabelArt | null>(korrektur?.art ?? null)
  const [anzahl, setAnzahl] = useState<number | null>(korrektur?.anzahl ?? null)
  const [laenge, setLaenge] = useState(() => laengeAus(korrektur))
  const [ohne, setOhne] = useState<OhneBlock[]>(korrektur?.ohne ?? [])
  const [fehler, setFehler] = useState<string | null>(null)
  const feldRef = useRef<HTMLDivElement>(null)
  const ausstehend = useRunLabelPending(id)
  const grenzen = art ? LABEL_LENGTH_LIMITS[art] : undefined
  const mitAnzahl = !!art && LABEL_COUNT_KINDS.includes(art)
  const zeigen = offen ?? (unsicher && !korrektur)

  // Der gedrückte Knopf verschwindet: Tastaturfokus ins Feld und danach zurück.
  const warOffen = useRef(zeigen)
  useEffect(() => {
    if (warOffen.current === zeigen) return
    warOffen.current = zeigen
    feldRef.current?.querySelector<HTMLElement>(zeigen ? '[role=group]' : 'button')?.focus({ preventScroll: true })
  }, [zeigen])

  async function speichern(neu: LabelArt | null) {
    setFehler(null)
    const feld = laenge.einheit, eingabe = feld === 'laenge_m' ? [laenge.meter] : [laenge.min, laenge.sek]
    const spanne = neu ? LABEL_LENGTH_LIMITS[neu]?.[feld] : undefined
    let wert: number | undefined
    if (spanne && eingabe.some(x => x.trim())) {
      const [a, b] = eingabe.map(x => /^\d*$/.test(x.trim()) ? Number(x) : NaN)
      wert = b === undefined ? a : a * 60 + b
      if (!(wert >= spanne[0] && wert <= spanne[1])) {
        const [von, hoechstens] = spanne.map(x => feld === 'laenge_m' ? x.toLocaleString('de-DE') : uhrzeit(x))
        setFehler(`Bitte eine Länge zwischen ${von} und ${hoechstens} ${feld === 'laenge_m' ? 'm' : 'min'} angeben oder das Feld leer lassen.`)
        return
      }
    }
    setOffen(false)
    if (!neu) { setArt(null); setAnzahl(null) }
    const { stored } = await saveRunLabel(id, neu, neu ? {
      ...(mitAnzahl && anzahl ? { anzahl } : {}), ...(wert !== undefined && { [feld]: wert }), ...(ohne.length && grenzen ? { ohne } : {}),
    } : {})
    feldRef.current?.scrollIntoView?.({ block: 'center' })   // Formular ist zu: Ergebnis wieder ins Bild
    if (!neu) feldRef.current?.querySelector('button')?.focus({ preventScroll: true })   // „Automatik verwenden“ ist weg
    if (!stored) setFehler('Nicht gespeichert, der Speicher auf diesem Gerät ist voll.')
  }

  /** Länge und entfernte Blöcke gehören zur Art: eine andere Art beginnt ohne sie. */
  function waehle(neu: LabelArt) {
    const alt = neu === korrektur?.art ? korrektur : null
    if (neu !== art) { setLaenge(laengeAus(alt)); setOhne(alt?.ohne ?? []); setAnzahl(alt?.anzahl ?? null) }
    setFehler(null)
    setArt(neu)
  }

  function umschalten(b: OhneBlock) {
    const neu = ohne.some(x => gleich(x, b)) ? ohne.filter(x => !gleich(x, b)) : [...ohne, b]
    setOhne(neu)
    setAnzahl(neu.length ? bloecke.filter(x => !neu.some(y => gleich(x, y))).length || null
      : korrektur?.art === art && !korrektur?.ohne ? korrektur?.anzahl ?? null : null)   // wieder die eigene Angabe
  }

  function oeffnen() {
    setArt(korrektur?.art ?? null)
    setAnzahl(korrektur?.anzahl ?? null)
    setLaenge(laengeAus(korrektur))
    setOhne(korrektur?.ohne ?? [])
    setFehler(null)
    setOffen(true)
  }

  return (
    <div className="mc-korrektur" ref={feldRef}>
      {!zeigen && (
        <div className="mc-links">
          <button type="button" onClick={oeffnen}>{korrektur ? 'Korrektur ändern' : 'Stimmt nicht? Korrigieren'}</button>
          {korrektur && <button type="button" onClick={() => speichern(null)}>Automatik verwenden</button>}
        </div>
      )}
      {zeigen && (
        <div className="mc-korrekturfeld" role="group" tabIndex={-1} aria-label="Einheit korrigieren">
          <strong>Was bist du gelaufen?</strong>
          <div className="mc-wahl">
            {LABEL_KINDS.map(k => (
              <button key={k} type="button" aria-pressed={art === k} onClick={() => waehle(k)}>{LABEL_NAMES[k]}</button>
            ))}
          </div>
          {mitAnzahl && (
            <div className="mc-zaehler">
              <span>Anzahl der Belastungen<span className="mc-m">{anzahl === null && vorschlag ? `Vorschlag: ${vorschlag}` : 'freiwillig'}</span></span>
              <button type="button" aria-label="Eine weniger" disabled={!(anzahl ?? vorschlag)} onClick={() => setAnzahl(n => (n ?? vorschlag ?? 0) > 1 ? (n ?? vorschlag!) - 1 : null)}>−</button>
              <span className="mc-n" aria-live="polite">{anzahl ?? '–'}</span>
              <button type="button" aria-label="Eine mehr" disabled={(anzahl ?? 0) >= LABEL_MAX_COUNT} onClick={() => setAnzahl(n => Math.min((n ?? vorschlag ?? 0) + 1, LABEL_MAX_COUNT))}>+</button>
            </div>
          )}
          {mitAnzahl && anzahl === null && vorschlag && (
            <div className="mc-links"><button type="button" onClick={() => setAnzahl(vorschlag)}>{vorschlag} übernehmen</button></div>
          )}
          {grenzen && (
            <div className="mc-laenge">
              <span>{mitAnzahl ? 'Länge je Belastung' : 'Länge'}<span className="mc-m">freiwillig</span></span>
              {grenzen.laenge_s && (
                <div className="mc-wahl">
                  {([['laenge_m', 'Meter'], ['laenge_s', 'Zeit']] as const).map(([e, name]) => (
                    <button key={e} type="button" aria-pressed={laenge.einheit === e} onClick={() => setLaenge(l => ({ ...l, einheit: e }))}>{name}</button>
                  ))}
                </div>
              )}
              <div className="mc-laengenfeld">
                {(laenge.einheit === 'laenge_m' ? [['meter', 'Länge in Metern', 'm']] as const : [['min', 'Minuten', 'min'], ['sek', 'Sekunden', 's']] as const)
                  .map(([feld, name, kurz]) => (
                    <label key={feld}>
                      <input type="text" inputMode="numeric" aria-label={name} value={laenge[feld]}
                        onChange={e => { const x = e.target.value; setLaenge(l => ({ ...l, [feld]: x })) }} />
                      {kurz}
                    </label>
                  ))}
              </div>
            </div>
          )}
          {grenzen && bloecke.length > 0 && (
            <div className="mc-blockwahl">
              <span>Erkannte Blöcke</span>
              <ul>
                {bloecke.map(b => {
                  const weg = ohne.some(x => gleich(x, b))
                  return (
                    <li key={`${b.start}-${b.dauer}`}>
                      <span className={weg ? 'mc-weg' : undefined}>ab {uhrzeit(b.start)}, {uhrzeit(b.dauer)} min</span>
                      <button type="button" onClick={() => umschalten(b)}>{weg ? 'Wieder aufnehmen' : 'Entfernen'}</button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {art === 'test' && <p className="mc-m">Dein Leistungsniveau ändert sich nur, wenn der Desktop den Lauf als Test bestätigt.</p>}
          <div className="mc-knoepfe">
            <Knopf zweit onClick={() => setOffen(false)}>{unsicher && !korrektur ? 'Später' : 'Abbrechen'}</Knopf>
            <Knopf disabled={!art} onClick={() => speichern(art)}>Speichern</Knopf>
          </div>
        </div>
      )}
      <div role="status" className="mc-m">
        {ausstehend && !fehler && 'Ausstehend: gilt auf diesem Gerät schon, der Desktop übernimmt es beim nächsten Abgleich.'}
      </div>
      {fehler && <div role="alert" className="mc-hinweis">{fehler}</div>}
    </div>
  )
}
