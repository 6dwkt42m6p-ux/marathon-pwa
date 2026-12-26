// Inhalt: Darstellung laden, speichern und auf <html> anwenden; beim Verlassen der neuen Ansicht abräumen.

import { useEffect, useLayoutEffect, useState } from 'react'
import {
  ladeDarstellung, speichereDarstellung, wirksameDarstellung, wendeDarstellungAn, entferneDarstellung,
  HELL_QUERY, type Darstellung,
} from '../../lib/ansicht'
import { useMedia } from './useMedia'

export function useDarstellung() {
  const [darstellung, setDarstellung] = useState<Darstellung>(ladeDarstellung)
  const theme = wirksameDarstellung(darstellung, useMedia(HELL_QUERY))

  useLayoutEffect(() => { wendeDarstellungAn(theme) }, [theme])
  useEffect(() => entferneDarstellung, [])

  function waehle(d: Darstellung) {
    speichereDarstellung(d)
    setDarstellung(d)
  }
  return { darstellung, theme, waehle }
}
