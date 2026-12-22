# Marathon Coach PWA — Claude Instructions

React + TypeScript + Vite PWA. GitHub Pages: `https://6dwkt42m6p-ux.github.io/marathon-pwa/`

## Architecture

```
src/
  components/       UI only — no business logic
    Analysis.tsx    Strava data, charts, coach analysis
    TodayWorkout.tsx  Today tab + race countdown
    TrainingPlan.tsx  Plan tab
    VdotPaces.tsx   Paces tab
    Settings.tsx    Settings + Strava OAuth + GitHub Sync
  lib/
    strava.ts       Re-Export-Index (T-275) — Importe bleiben `from './strava'`
    strava/         types · cache (localStorage) · auth (OAuth/Tokens) · api (Sync, Streams/Laps)
                    · parse (Parsing, Wochen, mondayOf/localISODate) · trend (VDOT/EF, T-194)
                    · load (TSS, ATL/CTL) · bulk (loadAnalyticsStreams) · classify (Workout/Strides, T-171)
                    Graph zyklenfrei; neues öffentliches Symbol → Fachmodul + Eintrag im Index
    analytics.ts    80/20, Stagnation, Adherence, Injury, Execution/Data Quality (coach.py-Ports)
    durability.ts   Durability-Trend (T-142) · plan.ts Plan-Generierung/-Sicht · injury.ts/notesSync.ts Write-back
    vdot.ts         Jack Daniels VDOT logic, pace zones, analysis
    storage.ts      AppSettings interface + localStorage helpers (incl. notes)
    githubSync.ts   GitHub-based device sync
```

## Orientierung (T-222)

`../Trainingscoach/docs/MODULES.md` (Zweck/Einstieg/Tests je Modul beider Repos: `grep -n -A3 "<modul>" …`) und
`../Trainingscoach/docs/SYMBOLS.md` (`grep -n "symbol" …`) nur greppen, nie voll lesen (D-089) → gezielt `Read` mit
offset/limit. Beide Dateien werden zentral im Trainingscoach-Repo gepflegt
(`python3 tools/gen_symbol_index.py` dort ausführen; das dortige Test-Gate prüft Aktualität).
Jede Datei unter `src/lib` + `src/components` beginnt mit einem `// Inhalt:`-Kopf (≤ 20 Zeilen:
Zweck, Einstieg, Abschnitte, Regeln) — Gate `src/lib/orientation.test.ts` (T-275). Erst den Kopf
lesen, dann gezielt springen.

## Coding Rules

- **Logic in lib/, never inline in components** — new calculations → `vdot.ts`, `analytics.ts` / `durability.ts` (coach.py ports) or the matching `strava/*.ts` module (re-exported via `strava.ts`)
- **No Plotly** — mobile-first, CSS bar charts only (`div` with percentage `width`)
- **No `any` without a comment explaining why**
- **localStorage keys** — define as constants near usage or in `storage.ts`
- **Action buttons persist immediately** — `saveSettings({...s, field: val})` + `onUpdate(next)` in the same handler. Never rely on a separate "Save" button to persist single actions. (Learned T-002)
- **Declaration order matters** — declare variables before referencing them (TS2448)

## Common Gotchas

- **GitHub Actions uses Secrets, not .env** — `VITE_STRAVA_CLIENT_SECRET` etc. must be set in repo Settings → Secrets → Actions
- **REDIRECT_URI on GitHub Pages** — always `window.location.origin + import.meta.env.BASE_URL`, never hardcode `'/'`
- **CSS scale segments** — calculate width as `(segmentEnd - scaleMin) / (scaleMax - scaleMin) * 100%`, never use boundary values directly as percentages (Learned T-003)
- **Re-render after child localStorage write** — use a version counter `noteVersion` in parent, increment via callback after save (Learned T-005)

## Build

```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
npm run build
```
Build must be clean before any commit. TypeScript errors are blockers.

## Strava OAuth

- Client ID: `246396` (in `.env` + GitHub Secrets)
- Callback domain registered: `6dwkt42m6p-ux.github.io`
- Auto-switch to Settings tab on `?code=` param, auto-sync after exchange
