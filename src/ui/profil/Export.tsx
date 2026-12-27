// Inhalt: Läufe der letzten 52 Wochen als CSV (T-351).

import { useState } from 'react'
import Karte from '../bausteine/Karte'
import Knopf from '../bausteine/Knopf'
import { useSyncData } from '../../hooks/useSyncData'
import { resolveNote } from '../../lib/notesSync'
import { loadNote } from '../../lib/storage'
import { getCachedActivities } from '../../lib/strava'
import { exportDatei, trainingCsv } from '../../lib/trainingExport'

export default function Export() {
  const { data, loading } = useSyncData()
  const [text, setText] = useState('')

  function lade() {
    const notizen = data?.plan?.notes
    const csv = trainingCsv(getCachedActivities(), id => resolveNote(loadNote(id), notizen?.[String(id)] ?? null))
    if (!csv) { setText('Auf diesem Gerät sind keine Läufe der letzten 52 Wochen gespeichert.'); return }
    // Mit BOM, sonst zeigt Excel Umlaute falsch.
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = exportDatei()
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    setText('Datei erstellt.')
  }

  return (
    <Karte titel="Trainingsdaten">
      <p className="mc-m">Alle Läufe der letzten 52 Wochen als CSV-Datei, mit Formwert und Notizen.</p>
      <Knopf zweit disabled={loading} onClick={lade}>CSV herunterladen</Knopf>
      {text && <div role="status" className="mc-m">{text}</div>}
    </Karte>
  )
}
