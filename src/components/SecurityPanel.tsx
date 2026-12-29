import { useEffect, useState } from 'react'
import {
  appLockEnabled,
  disablePush,
  enablePush,
  passkeyMessage,
  passkeysSupported,
  pushEnabled,
  pushSupported,
  registerPasskey,
  setAppLock,
  unlockWithPasskey,
} from '../lib/device'
import { useStore } from '../state/store'

export function SecurityPanel() {
  const { syncStatus } = useStore()
  const [lock, setLock] = useState(appLockEnabled)
  const [push, setPush] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const linked = syncStatus === 'saved' || syncStatus === 'saving'

  useEffect(() => {
    void pushEnabled().then(setPush)
  }, [])

  const run = async (task: () => Promise<string>, explain: (reason: unknown) => string) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setMessage(await task())
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setBusy(false)
    }
  }

  const plain = (reason: unknown) => (reason instanceof Error ? reason.message : 'That did not work. Please try again.')

  return (
    <section className="detail-block">
      <h3>Face ID and notifications</h3>
      <p className="muted">
        Face ID signs you in on a new phone without a code, and can lock the app on this one.
      </p>
      <div className="stack">
        {passkeysSupported() ? (
          <>
            <button
              type="button"
              className="secondary-btn"
              disabled={busy || !linked}
              onClick={() =>
                void run(async () => {
                  await registerPasskey()
                  return 'Face ID is set up.'
                }, passkeyMessage)
              }
            >
              Set up Face ID
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={busy}
              aria-pressed={lock}
              onClick={() =>
                void run(async () => {
                  if (!lock) {
                    // Proves Face ID works here before anything is hidden behind it.
                    await unlockWithPasskey()
                  }
                  setAppLock(!lock)
                  setLock(!lock)
                  return lock ? 'App lock is off.' : 'The app will ask for Face ID when you open it.'
                }, passkeyMessage)
              }
            >
              {lock ? 'Turn off app lock' : 'Lock the app with Face ID'}
            </button>
          </>
        ) : (
          <p className="muted">This device does not support Face ID in web apps.</p>
        )}
        {pushSupported() ? (
          <button
            type="button"
            className="secondary-btn"
            disabled={busy || !linked}
            aria-pressed={push}
            onClick={() =>
              void run(async () => {
                if (push) await disablePush()
                else await enablePush()
                setPush(!push)
                return push ? 'Notifications are off.' : 'Notifications are on. A test one is on its way.'
              }, plain)
            }
          >
            {push ? 'Turn off notifications' : 'Turn on notifications'}
          </button>
        ) : (
          <p className="muted">For notifications, add the app to your Home Screen and open it from there.</p>
        )}
      </div>
      {message ? <p className="note">{message}</p> : null}
      {error ? <p className="alert">{error}</p> : null}
    </section>
  )
}
