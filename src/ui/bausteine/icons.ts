// Inhalt: SVG-Pfade der Symbole (aus dem Mockup).

export const ICONS = {
  heute: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 100 8 4 4 0 000-8z',
  plan: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  einheiten: 'M4 6h16M4 12h16M4 18h10',
  form: 'M3 17l5-6 4 3 8-9',
  profil: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-5 4-7 8-7s7 2 8 7',
  sonne: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  mond: 'M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z',
  zu: 'M6 6l12 12M18 6L6 18',
  links: 'M15 5l-7 7 7 7',
  rechts: 'M9 5l7 7-7 7',
  haken: 'M4 12l5 5L20 6',
} as const

export type IconName = keyof typeof ICONS
