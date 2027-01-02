// Inhalt: „Wie war’s?“ — Gefühl, Notiz und Verpflegung einer Einheit.
// Regeln: Zustand und Speichern in hooks/useNotiz, Gel-Schritte in lib/fuelLog.

import Knopf from '../bausteine/Knopf'
import { useNotiz } from '../../hooks/useNotiz'
import { canLogFuel, gelCountText, gelSize, stepCarbs } from '../../lib/fuelLog'
import type { ActivitySummary } from '../../lib/strava'
import type { SyncedPlan } from '../../lib/githubSync'

const GEFUEHL = ['Schlecht', 'Zäh', 'Okay', 'Gut', 'Super']

export default function Notiz({ akt, plan, onGespeichert }: { akt: ActivitySummary; plan: SyncedPlan | null; onGespeichert: () => void }) {
  const n = useNotiz({ act: akt, syncedNotes: plan?.notes, onNoteSaved: onGespeichert })
  const gelG = gelSize(plan?.fuel?.gel_g)
  const { fuelCarbs: carbs, fuelGut: magen } = n
  const schritt = (dir: 1 | -1, zeichen: string, name: string) => {
    const neu = stepCarbs(carbs, dir, gelG)
    return <button type="button" aria-label={name} disabled={neu === null} onClick={() => neu !== null && n.setFuelCarbs(neu)}>{zeichen}</button>
  }
  return (
    <section className="mc-notiz">
      <h3>Wie war’s?</h3>
      <div className="mc-wahl mc-wahl-fuenf" role="group" aria-label="Gefühl">
        {GEFUEHL.map((text, i) => (
          <button key={text} type="button" aria-pressed={n.noteRating === i + 1}
            onClick={() => n.setNoteRating(alt => alt === i + 1 ? 0 : i + 1)}>{text}</button>
        ))}
      </div>
      <textarea rows={3} aria-label="Notiz" value={n.noteText} onChange={e => n.setNoteText(e.target.value)}
        placeholder="Besonderheiten, Müdigkeit, Stimmung" />
      {canLogFuel(akt.durationSec) && (
        <>
          <div className="mc-zaehler">
            <span>Gels genommen<span className="mc-m">{carbs === null ? `je ${gelG} g Kohlenhydrate` : `${carbs} g Kohlenhydrate`}</span></span>
            {schritt(-1, '−', 'Ein Gel weniger')}
            <span className="mc-n" aria-live="polite">{carbs === null ? '–' : gelCountText(carbs, gelG)}</span>
            {schritt(1, '+', 'Ein Gel mehr')}
          </div>
          <div>Magengefühl <span className="mc-m">1 starke Beschwerden, 5 keine</span></div>
          <div className="mc-wahl mc-wahl-fuenf" role="group" aria-label="Magengefühl">
            {[1, 2, 3, 4, 5].map(v => (
              <button key={v} type="button" aria-label={`Magengefühl ${v} von 5`} aria-pressed={magen === v} onClick={() => n.setFuelGut(v)}>{v}</button>
            ))}
          </div>
          {(carbs === null) !== (magen === null) && (
            <div role="status" className="mc-m">{carbs === null ? 'Gels fehlen noch (0 = ohne Verpflegung).' : 'Magengefühl fehlt noch.'}</div>
          )}
          {(carbs !== null || magen !== null) && (
            <button type="button" className="mc-link" onClick={() => { n.setFuelCarbs(null); n.setFuelGut(null) }}>Verpflegung entfernen</button>
          )}
        </>
      )}
      <div className="mc-knoepfe">
        {n.noteSaved && <Knopf zweit onClick={n.handleDeleteNote}>Löschen</Knopf>}
        <Knopf disabled={!n.canSaveNote} onClick={n.handleSaveNote}>Speichern</Knopf>
      </div>
      <div role="status" className="mc-m">
        {n.noteSaved && `Gespeichert am ${new Date(n.noteSaved.savedAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`}
      </div>
      {n.versandFehler && <div role="status" className="mc-m">Noch nicht an den Mac gesendet, die App holt es später nach. {n.versandFehler}</div>}
      {n.noteSaveError && <div role="alert" className="mc-hinweis">Nicht gespeichert, der Speicher auf diesem Gerät ist voll.</div>}
    </section>
  )
}
