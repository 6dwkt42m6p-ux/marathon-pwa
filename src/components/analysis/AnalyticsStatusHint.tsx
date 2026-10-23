// Inhalt: Lade-/Teilstand-Hinweis für Stream-abhängige Auswertungen (Lap-/Stream-Bulk-Load); aus Analysis.tsx (T-299).
// Einstieg: AnalyticsStatusHint({ loading, partial, fetched, total }).
// Regeln: reine Darstellung (T-124-fix).



export function AnalyticsStatusHint({ loading, partial, fetched, total }: {
  loading: boolean
  partial: boolean
  fetched: number
  total: number
}) {
  return (
    <>
      {loading && (
        <div style={{ fontSize: '11px', color: 'var(--text-2)', padding: '4px 0', textAlign: 'center' }}>
          Lade Lap- &amp; Stream-Daten…
        </div>
      )}
      {!loading && partial && (
        <div style={{ fontSize: '11px', color: '#e6a817', padding: '4px 8px', background: '#e6a81711', borderRadius: '6px', marginBottom: '4px' }}>
          {fetched}/{total} Aktivitäten ausgewertet (Rate-Limit — vollständige Daten beim nächsten Öffnen)
        </div>
      )}
    </>
  )
}
