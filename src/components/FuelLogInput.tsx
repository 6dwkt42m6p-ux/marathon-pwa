// Inhalt: Verpflegungseingabe der Laufnotiz (T-339) — Stepper „Gels“ und Magengefühl 1–5.
// Einstieg: FuelLogInput({ carbs, gut, gelG, onCarbs, onGut, onClear }) — Zustand liegt in RunDetail.
// Regeln: reine Darstellung; Schritte und Grenzen in lib/fuelLog. Touch-Ziele ≥ 44 px.

import { gelCountText, stepCarbs } from '../lib/fuelLog'

const BTN: React.CSSProperties = {
  minWidth: '44px', minHeight: '44px', fontSize: '16px', borderRadius: '8px',
  border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-1)', cursor: 'pointer',
}
const LABEL: React.CSSProperties = { fontSize: '12px', color: 'var(--text-2)' }

export function FuelLogInput({ carbs, gut, gelG, onCarbs, onGut, onClear }: {
  carbs: number | null
  gut: number | null
  gelG: number
  onCarbs: (v: number) => void
  onGut: (v: number) => void
  onClear: () => void
}) {
  const step = (dir: 1 | -1, sign: string, label: string) => {
    const next = stepCarbs(carbs, dir, gelG)
    return (
      <button type="button" aria-label={label} disabled={next === null}
        onClick={() => { if (next !== null) onCarbs(next) }}
        style={{ ...BTN, opacity: next === null ? 0.4 : 1 }}>
        {sign}
      </button>
    )
  }
  const hint = carbs === null && gut !== null ? 'Gels fehlen noch (0 = ohne Verpflegung).'
    : carbs !== null && gut === null ? 'Magengefühl fehlt noch.' : null
  return (
    <div data-testid="fuel-log" style={{ marginTop: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{ ...LABEL, flex: 1 }}>Gels (je {gelG} g)</span>
        {step(-1, '−', 'Ein Gel weniger')}
        <span aria-live="polite" style={{ minWidth: '76px', textAlign: 'center', fontSize: '13px', fontWeight: 600 }}>
          {carbs === null ? '–' : `${gelCountText(carbs, gelG)} · ${carbs} g`}
        </span>
        {step(1, '+', 'Ein Gel mehr')}
      </div>
      <div style={{ ...LABEL, margin: '8px 0 4px' }}>Magengefühl (1 starke Beschwerden, 5 keine)</div>
      <div style={{ display: 'flex', gap: '6px' }}>
        {[1, 2, 3, 4, 5].map(v => (
          <button key={v} type="button" aria-label={`Magengefühl ${v} von 5`} aria-pressed={gut === v}
            onClick={() => onGut(v)}
            style={{ ...BTN, flex: 1, ...(gut === v ? { background: 'var(--accent)', color: '#fff' } : {}) }}>
            {v}
          </button>
        ))}
      </div>
      {hint && <div role="status" style={{ fontSize: '12px', color: '#FFC107', marginTop: '6px' }}>{hint}</div>}
      {(carbs !== null || gut !== null) && (
        <button type="button" onClick={onClear}
          style={{ ...BTN, border: 'none', padding: 0, fontSize: '12px', color: 'var(--text-2)', textDecoration: 'underline' }}>
          Verpflegung entfernen
        </button>
      )}
    </div>
  )
}
