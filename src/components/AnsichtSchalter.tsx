// Inhalt: Schalter „Neue Ansicht“ in den alten Einstellungen (T-346).

export default function AnsichtSchalter({ onEin }: { onEin: () => void }) {
  return (
    <div className="tab-content" style={{ paddingBottom: 0 }}>
      <div className="section-title">Neue Ansicht</div>
      <div className="settings-group">
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }}>
          <span style={{ fontSize: '13px' }}>Neue Ansicht zum Ausprobieren (dieselben Daten, jederzeit zurück)</span>
          <input type="checkbox" role="switch" checked={false} onChange={onEin} style={{ width: 24, height: 24, flex: 'none' }} />
        </label>
      </div>
    </div>
  )
}
