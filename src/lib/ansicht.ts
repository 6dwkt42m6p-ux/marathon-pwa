// Inhalt: Geräte-Einstellungen der Oberfläche — Schalter „Neue Ansicht“ und Darstellung dunkel/hell/auto.
// Einstieg: ladeNeueAnsicht, ladeDarstellung, wendeDarstellungAn, entferneDarstellung.
// Regeln: nie synchronisiert. Das Startskript in index.html spiegelt Schlüssel und Farben (ansicht.test.ts).

export type Darstellung = 'dunkel' | 'hell' | 'auto'
export type Theme = 'dark' | 'light'

export const VIEW_KEY = 'mc_neue_ansicht'
export const THEME_KEY = 'mc_darstellung'
export const HINTERGRUND: Record<Theme, string> = { dark: '#0D151A', light: '#EDF1F3' }
export const ALTE_THEME_COLOR = '#1C2333'
export const HELL_QUERY = '(prefers-color-scheme: light)'

function lies(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function schreib(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch { /* Speicher voll: gilt nur bis zum Neuladen */ }
}

export const ladeNeueAnsicht = (): boolean => lies(VIEW_KEY) === '1'
export const speichereNeueAnsicht = (an: boolean): void => schreib(VIEW_KEY, an ? '1' : '0')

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

export function entferneDarstellung(): void {
  delete document.documentElement.dataset.mcTheme
  themeColor(ALTE_THEME_COLOR)
}
