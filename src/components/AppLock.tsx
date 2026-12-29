import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getSyncKey } from '../lib/api'
import { appLockEnabled, passkeyMessage, unlockWithPasskey } from '../lib/device'

const RELOCK_AFTER_MS = 2 * 60_000

/** Hides the app until the owner passes Face ID. The recovery key is the way in if Face ID stops working. */
export function AppLock({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(appLockEnabled)
  const [recovering, setRecovering] = useState(false)
  const [entry, setEntry] = useState('')
  const [error, setError] = useState('')
  const hiddenAt = useRef<number | null>(null)

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
      } else {
        const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0
        hiddenAt.current = null
        if (away > RELOCK_AFTER_MS && appLockEnabled()) setLocked(true)
      }
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  const unlock = async () => {
    setError('')
    try {
      await unlockWithPasskey()
      setLocked(false)
    } catch (reason) {
      setError(passkeyMessage(reason))
    }
  }

  return (
    <>
      {/* Hidden rather than removed, so a half-finished form survives a relock. */}
      <div hidden={locked}>{children}</div>
      {locked ? (
        <div className="app-shell">
          <section className="lock-screen">
            <h1>
              <img src="/pwa-512.png" alt="Wags &amp; Walks" width="200" height="200" />
            </h1>
            {recovering ? (
              <form
                className="form"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (entry.trim() === getSyncKey()) setLocked(false)
                  else setError('That is not the recovery key for this app.')
                }}
              >
                <label>
                  Recovery key
                  <input
                    value={entry}
                    onChange={(event) => setEntry(event.target.value)}
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                </label>
                <button type="submit" className="primary-btn">
                  Unlock
                </button>
              </form>
            ) : (
              <>
                <button type="button" className="primary-btn wide" onClick={() => void unlock()}>
                  Unlock with Face ID
                </button>
                <button type="button" className="text-btn" onClick={() => setRecovering(true)}>
                  Use recovery key
                </button>
              </>
            )}
            {error ? <p className="alert">{error}</p> : null}
          </section>
        </div>
      ) : null}
    </>
  )
}
