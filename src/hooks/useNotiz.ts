// Inhalt: Notiz, Befinden und Verpflegung einer Aktivität — Zustand, Speichern, Löschen (T-348).
// Einstieg: useNotiz({ act, syncedNotes, onNoteSaved }) — genutzt von src/ui/einheiten/Notiz.
// Regeln: lokal zuerst, Versand über syncActions; Regeln der Verpflegung in lib/fuelLog.

import { useState } from 'react'
import { localISODate, type ActivitySummary } from '../lib/strava'
import { loadNote, saveNote, deleteNote, type ActivityNote, type FuelLog } from '../lib/storage'
import { pushNoteMutations } from '../lib/syncActions'
import { fehlerText } from '../lib/fehlerText'
import { buildSaveNoteMutation, buildDeleteNoteMutation, resolveNote, type SyncedNote } from '../lib/notesSync'

interface Args {
  act: ActivitySummary
  // T-156: Desktop→PWA synced notes (plan.notes), for display merge via resolveNote
  syncedNotes?: Record<string, SyncedNote>
  onNoteSaved: () => void
}

export function useNotiz({ act, syncedNotes, onNoteSaved }: Args) {
  // T-156: merge local localStorage note with synced Desktop note via resolveNote.
  // Local wins when its savedAt >= synced.saved_at (freshest write wins).
  const syncedNote = syncedNotes?.[String(act.id)] ?? null
  const effectiveNote                  = resolveNote(loadNote(act.id), syncedNote)
  const [noteText,   setNoteText]     = useState<string>(effectiveNote?.text ?? '')
  const [noteRating, setNoteRating]   = useState<number>(effectiveNote?.rating ?? 0)
  const [noteSaved,  setNoteSaved]    = useState<ActivityNote | null>(effectiveNote)
  const [fuelCarbs,  setFuelCarbs]    = useState<number | null>(effectiveNote?.fuel?.carbs_g ?? null)
  const [fuelGut,    setFuelGut]      = useState<number | null>(effectiveNote?.fuel?.gut ?? null)
  const [deletedHere, setDeletedHere] = useState(false)  // T-339: „Löschen“ in dieser Ansicht getippt
  // T-170: saveNote() can fail on quota-exhaustion — surfaced instead of a false success.
  const [noteSaveError, setNoteSaveError] = useState<string | null>(null)

  const [versandFehler, setVersandFehler] = useState<string | null>(null)

  // T-156: enqueue note mutation in pending list + best-effort push to GitHub.
  // localStorage write (optimistic) happens first; push errors only inform — mutation
  // stays in the pending list for the next flush (App.tsx startup or manual sync in Profil).
  // T-170: appendPendingNoteMutation can fail to persist the queue (quota). If so, the
  // mutation is added to the in-memory payload directly so this immediate push attempt still
  // carries it — the queue write failing must not silently drop the mutation from this flush.
  async function enqueueMutationAndPush(mutation: ReturnType<typeof buildSaveNoteMutation> | ReturnType<typeof buildDeleteNoteMutation>) {
    try {
      // T-282: enqueue (synchronous, before any await) → fetch(force) → push all pending with
      // 409-rebuild (compacted per activity_id, T-260 P-04) → pushed marker on success.
      await pushNoteMutations(mutation)
      setVersandFehler(null)
    } catch (e) {
      setVersandFehler(fehlerText(e))
      // Offline or conflict — mutation stays in pending list for next flush (if it was queued;
      // if queuing itself failed in pushNoteMutations, it is lost until the user re-saves — the App-level
      // STORAGE_WARNING_KEY banner already fired via safeSetItem).
    }
  }

  // T-339: nur eine echte Änderung wird gesendet (Objekt/null); sonst fehlt der Schlüssel und der
  // Desktop behält seinen Bestand — auch Grammzahlen, die kein Vielfaches der Gelgröße sind.
  const savedFuel = noteSaved?.fuel ?? null
  const fuelHalf  = (fuelCarbs === null) !== (fuelGut === null)
  const fuelEmpty = fuelCarbs === null && fuelGut === null
  const fuelDirty = fuelCarbs !== (savedFuel?.carbs_g ?? null) || fuelGut !== (savedFuel?.gut ?? null)
  const noteEmpty = !noteText.trim() && noteRating === 0 && fuelEmpty
  const canSaveNote = !fuelHalf && (!noteEmpty || savedFuel !== null)

  function fuelChange(): FuelLog | null | undefined {
    if (fuelCarbs !== null && fuelGut !== null && fuelDirty) {
      return { carbs_g: fuelCarbs, gut: fuelGut, dur_min: Math.round(act.durationSec / 60), date: localISODate(act.date) }
    }
    // Nach „Löschen“ hält der Desktop seinen Wert noch bis zum nächsten Abgleich → ausdrücklich löschen.
    // Nur `!noteSaved` genügt nicht: So sieht es auch aus, wenn der Desktop-Stand erst nach dem Öffnen eintrifft.
    if (fuelEmpty && (fuelDirty || (deletedHere && !noteSaved && syncedNote?.fuel))) return null
    return undefined
  }

  async function handleSaveNote() {
    if (!canSaveNote) return
    if (noteEmpty) return handleDeleteNote()  // einziger Inhalt war die entfernte Verpflegung
    const fuel = fuelChange()
    const ok = saveNote(act.id, noteText.trim(), noteRating, fuel === undefined ? noteSaved?.fuel : fuel)
    if (!ok) {
      // T-170: Kern des Tickets — Rückgabewert auswerten statt Erfolg vortäuschen.
      setNoteSaveError('Notiz konnte nicht gespeichert werden — Speicher voll.')
      return
    }
    setNoteSaveError(null)
    const saved = loadNote(act.id)!
    setNoteSaved(saved)
    onNoteSaved()
    await enqueueMutationAndPush(buildSaveNoteMutation(act.id, noteText.trim(), noteRating, fuel))
  }

  async function handleDeleteNote() {
    deleteNote(act.id)
    setNoteText('')
    setNoteRating(0)
    setFuelCarbs(null)
    setFuelGut(null)
    setNoteSaved(null)
    setDeletedHere(true)
    onNoteSaved()
    await enqueueMutationAndPush(buildDeleteNoteMutation(act.id))
  }

  return {
    noteText, setNoteText, noteRating, setNoteRating, noteSaved, noteSaveError, versandFehler, canSaveNote, handleSaveNote, handleDeleteNote,
    fuelCarbs, setFuelCarbs, fuelGut, setFuelGut,
  }
}
