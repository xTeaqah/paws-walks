import { Component, type ReactNode } from 'react'

/** Shown instead of a blank page when a screen crashes. Saved records are not touched. */
export class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="app-shell">
        <section className="lock-screen">
          <h1>Something went wrong</h1>
          <p className="muted">Your records are safe. Reload to carry on.</p>
          <button type="button" className="primary-btn wide" onClick={() => window.location.reload()}>
            Reload
          </button>
        </section>
      </div>
    )
  }
}
