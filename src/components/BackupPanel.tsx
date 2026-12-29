import { useState } from 'react'
import { createPairingCode, getSyncKey } from '../lib/api'
import { passkeyMessage, passkeysSupported, signInWithPasskey } from '../lib/device'
import { useStore, type PendingLink, type SyncStatus } from '../state/store'
import type { AppData } from '../types'

const STATUS_TEXT: Record<SyncStatus, string> = {
  checking: 'Checking the database…',
  saving: 'Saving…',
  saved: 'Everything is saved to the database.',
  offline: 'No connection. Changes are kept on this device and will save when you are back online.',
  locked: 'This device is not linked, so its records are only stored here.',
}

function describe(data: AppData): string {
  const clients = data.clients.length
  const walks = data.walks.length
  return `${clients} ${clients === 1 ? 'client' : 'clients'}, ${walks} ${walks === 1 ? 'walk' : 'walks'}`
}

export function BackupPanel() {
  const { data, syncStatus, prepareLink, finishLink } = useStore()
  const [entry, setEntry] = useState('')
  const [code, setCode] = useState<{ code: string; minutes: number } | null>(null)
  const [pending, setPending] = useState<PendingLink | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (task: () => Promise<void>, explain?: (reason: unknown) => string) => {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (reason) {
      setError(
        explain?.(reason) ?? (reason instanceof Error ? reason.message : 'Something went wrong. Please try again.'),
      )
    } finally {
      setBusy(false)
    }
  }

  const open = async (codeOrKey: string) => {
    const link = await prepareLink(codeOrKey)
    if (link.remote) setPending(link)
    else await finishLink(link, 'local')
  }

  const finish = (link: PendingLink, keep: 'remote' | 'local') =>
    run(async () => {
      await finishLink(link, keep)
      setPending(null)
      setEntry('')
    })

  return (
    <section className="detail-block">
      <h3>Backup and devices</h3>
      <p className={syncStatus === 'locked' ? 'alert' : 'muted'}>{STATUS_TEXT[syncStatus]}</p>

      {pending?.remote ? (
        <div className="stack">
          <p>Which records do you want to keep? The other set will be replaced on every linked device.</p>
          <button
            type="button"
            className="primary-btn"
            disabled={busy}
            onClick={() => void finish(pending, 'remote')}
          >
            Database: {describe(pending.remote)}
          </button>
          <button
            type="button"
            className="secondary-btn"
            disabled={busy}
            onClick={() => void finish(pending, 'local')}
          >
            This device: {describe(data)}
          </button>
        </div>
      ) : syncStatus === 'locked' ? (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            void run(() => open(entry))
          }}
        >
          {passkeysSupported() ? (
            <button
              type="button"
              className="primary-btn"
              disabled={busy}
              onClick={() => void run(async () => open(await signInWithPasskey()), passkeyMessage)}
            >
              Sign in with Face ID
            </button>
          ) : null}
          <p className="muted">
            No Face ID set up yet? On the device that is already linked, open Settings and tap Link another device. Then type the code here.
          </p>
          <label>
            Code or recovery key
            <input
              value={entry}
              onChange={(event) => setEntry(event.target.value)}
              autoComplete="one-time-code"
              autoCapitalize="none"
              autoCorrect="off"
            />
          </label>
          <button type="submit" className="secondary-btn" disabled={busy || !entry.trim()}>
            Link this device
          </button>
        </form>
      ) : (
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
            onClick={() => void run(async () => setCode(await createPairingCode()))}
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
      )}
      {error ? <p className="alert">{error}</p> : null}
    </section>
  )
}
