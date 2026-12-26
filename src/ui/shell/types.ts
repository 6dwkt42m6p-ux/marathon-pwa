// Inhalt: Props, die App.tsx an die neue Ansicht durchreicht.

import type { AppSettings } from '../../lib/storage'
import type { SyncedThreshold } from '../../lib/strava'
import type { Darstellung } from '../../lib/ansicht'
import type { Route } from './route'

/** Was App.tsx an die neue Ansicht durchreicht — Zustand und Sync bleiben dort. */
export interface AppDaten {
  settings: AppSettings
  onUpdate: (s: AppSettings) => void
  activitiesVersion: number
  effectiveVdot: number
  vdotSynchron: boolean
  usingDefaultVdot: boolean
  syncedFtp: number | null
  syncedThreshold: SyncedThreshold | null
  online: boolean
  speicherWarnung: string | null
  onWarnungZu: () => void
  onAlteAnsicht: () => void
}

export interface BereichProps extends AppDaten {
  route: Route
  gehe: (r: Route, ersetzen?: boolean) => void
  schliesse: (bereich: Route['bereich']) => void
  darstellung: Darstellung
  waehleDarstellung: (d: Darstellung) => void
}
