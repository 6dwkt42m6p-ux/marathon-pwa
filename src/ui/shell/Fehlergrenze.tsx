// Inhalt: Fehlergrenze je Bereich; ein Renderfehler bleibt örtlich.

import { Component, type ReactNode } from 'react'

interface Props { children: ReactNode; ersatz?: ReactNode }

export default class Fehlergrenze extends Component<Props, { fehler: boolean }> {
  state = { fehler: false }
  static getDerivedStateFromError() { return { fehler: true } }

  render() {
    if (!this.state.fehler) return this.props.children
    return this.props.ersatz ?? (
      <div className="mc-karte" role="alert">
        <h2>Dieser Bereich lässt sich gerade nicht anzeigen</h2>
        <p className="mc-m">Die anderen Bereiche funktionieren weiter.</p>
        <button type="button" className="mc-btn2" onClick={() => this.setState({ fehler: false })}>Erneut versuchen</button>
      </div>
    )
  }
}
