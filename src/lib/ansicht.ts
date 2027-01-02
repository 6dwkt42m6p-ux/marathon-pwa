// Inhalt: Geräte-Einstellungen der Oberfläche — Darstellung dunkel/hell/auto.
// Einstieg: ladeDarstellung, wendeDarstellungAn, raeumeSpeicherAuf (einmal beim Start).
// Regeln: nie synchronisiert. Das Startskript in index.html spiegelt Schlüssel und Farben (ansicht.test.ts).

export type Darstellung = 'dunkel' | 'hell' | 'auto'
export type Theme = 'dark' | 'light'

/** Schalter der entfernten alten Ansicht (bis T-352). */
export const ALT_VIEW_KEY = 'mc_neue_ansicht'
export const THEME_KEY = 'mc_darstellung'
export const HINTERGRUND: Record<Theme, string> = { dark: '#0D151A', light: '#EDF1F3' }
export const HELL_QUERY = '(prefers-color-scheme: light)'

function lies(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function schreib(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch { /* Speicher voll: gilt nur bis zum Neuladen */ }
}

export function raeumeSpeicherAuf(): void {
  try { localStorage.removeItem(ALT_VIEW_KEY) } catch { /* Speicher gesperrt */ }
}

export function ladeDarstellung(): Darstellung {
  const v = lies(THEME_KEY)
  return v === 'hell' || v === 'auto' ? v : 'dunkel'
}
export const speichereDarstellung = (d: Darstellung): void => schreib(THEME_KEY, d)

export function wirksameDarstellung(d: Darstellung, systemHell: boolean): Theme {
  if (d === 'auto') return systemHell ? 'light' : 'dark'
  return d === 'hell' ? 'light' : 'dark'
}

function themeColor(farbe: string): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', farbe)
}

export function wendeDarstellungAn(theme: Theme): void {
  document.documentElement.dataset.mcTheme = theme
  themeColor(HINTERGRUND[theme])
}
