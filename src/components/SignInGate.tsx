import { useEffect, useState, type ReactNode } from 'react'
import { fetchPasswordSet, signInWithPassword } from '../lib/api'
import { passkeyMessage, passkeysSupported, signInWithPasskey } from '../lib/device'
import { getSyncedAt, hasOwnRecords } from '../lib/storage'
import { useStore, type PendingLink } from '../state/store'
import type { AppData } from '../types'
import { PasswordField } from './PasswordField'

function describe(data: AppData): string {
  const clients = data.clients.length
  const walks = data.walks.length
  return `${clients} ${clients === 1 ? 'client' : 'clients'}, ${walks} ${walks === 1 ? 'walk' : 'walks'}`
}

function SignIn() {
  const { data, prepareLink, finishLink } = useStore()
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null)
  const [password, setPassword] = useState('')
  const [entry, setEntry] = useState('')
  const [pending, setPending] = useState<PendingLink | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') fetchPasswordSet().then(setPasswordSet, () => {})
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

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
    // Asks the browser not to clear this device's sign-in when it is short of space.
    void navigator.storage?.persist?.().catch(() => {})
    if (link.remote && hasOwnRecords(data)) setPending(link)
    else await finishLink(link, link.remote ? 'remote' : 'local')
  }

  if (pending?.remote) {
    return (
      <div className="stack wide">
        <p>
          This device has records of its own. Which do you want to keep? The other set will be replaced on every device.
        </p>
        <button
          type="button"
          className="primary-btn"
          disabled={busy}
          onClick={() => void run(() => finishLink(pending, 'remote'))}
        >
          Saved online: {describe(pending.remote)}
        </button>
        <button
          type="button"
          className="secondary-btn"
          disabled={busy}
          onClick={() => void run(() => finishLink(pending, 'local'))}
        >
          This device: {describe(data)}
        </button>
        {error ? <p className="alert">{error}</p> : null}
      </div>
    )
  }

  return (
    <div className="stack wide">
      {passwordSet === false ? (
        <p className="note">
          No password has been chosen yet. Open the app on the device that is already signed in, go to Settings and
          choose one. Then come back here.
        </p>
      ) : (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => open(await signInWithPassword(password)))
          }}
        >
          <PasswordField label="Password" value={password} onChange={setPassword} />
          <button type="submit" className="primary-btn" disabled={busy || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      )}
      {passkeysSupported() ? (
        <button
          type="button"
          className="secondary-btn"
          disabled={busy}
          onClick={() => void run(async () => open(await signInWithPasskey()), passkeyMessage)}
        >
          Sign in with Face ID
        </button>
      ) : null}
      {error ? <p className="alert">{error}</p> : null}
      <details>
        <summary>Another way in</summary>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            void run(() => open(entry))
          }}
        >
          <p className="muted">
            On a signed-in device, open Settings and tap Link another device to get a code. Your recovery key works too.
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
            Continue
          </button>
        </form>
      </details>
    </div>
  )
}

/** Shows nothing of the app until this device has signed in once. After that it opens straight away, even offline. */
export function SignInGate({ children }: { children: ReactNode }) {
  const { syncStatus } = useStore()
  const locked = syncStatus === 'locked'
  const [asked, setAsked] = useState(locked)
  if (locked && !asked) setAsked(true)
  if (asked && (syncStatus === 'saved' || syncStatus === 'saving')) setAsked(false)

  // Once shown, the form stays up through a dropped connection so nothing typed is lost.
  const signingIn = locked || asked
  if (!signingIn && (getSyncedAt() || syncStatus === 'saved')) return children

  return (
    <div className="app-shell">
      <section className="lock-screen">
        <h1>
          <img src="/pwa-512.png" alt="Wags &amp; Walks" width="200" height="200" />
        </h1>
        {signingIn ? (
          <SignIn />
        ) : (
          <p className="muted">{syncStatus === 'offline' ? 'No connection. Trying again…' : 'Opening…'}</p>
        )}
      </section>
    </div>
  )
}
