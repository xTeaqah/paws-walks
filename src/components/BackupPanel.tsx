import { useState } from 'react'
import { createPairingCode, getSyncKey } from '../lib/api'
import { useStore, type SyncStatus } from '../state/store'

const STATUS_TEXT: Record<SyncStatus, string> = {
  checking: 'Checking the database…',
  saving: 'Saving…',
  saved: 'Everything is saved to the database.',
  offline: 'No connection. Changes are kept on this device and will save when you are back online.',
  locked: 'This device is signed out.',
}

export function BackupPanel() {
  const { syncStatus } = useStore()
  const [code, setCode] = useState<{ code: string; minutes: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const getCode = async () => {
    setBusy(true)
    setError('')
    try {
      setCode(await createPairingCode())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="detail-block">
      <h3>Backup and devices</h3>
      <p className="muted">{STATUS_TEXT[syncStatus]}</p>

      <div className="stack">
        {code ? (
          <p className="pair-code">
            <strong>{code.code}</strong>
            <span>Type this on the other device within {code.minutes} minutes.</span>
          </p>
        ) : null}
        <button
          type="button"
          className="secondary-btn"
          disabled={busy || syncStatus === 'offline'}
          onClick={() => void getCode()}
        >
          {code ? 'Get a new code' : 'Link another device'}
        </button>
        <details>
          <summary>Recovery key</summary>
          <p className="muted">
            Save this somewhere private. It gets you back in if you lose every linked device.
          </p>
          <p className="share-link">{getSyncKey()}</p>
        </details>
      </div>
      {error ? <p className="alert">{error}</p> : null}
    </section>
  )
}
