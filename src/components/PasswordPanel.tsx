import { useState } from 'react'
import { useStore } from '../state/store'
import { PasswordField } from './PasswordField'

export function PasswordPanel() {
  const { passwordSet, savePassword, syncStatus } = useStore()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const save = async () => {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await savePassword(password)
      setPassword('')
      setMessage('Password saved. Type it once on each new device and it stays signed in.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The password could not be saved. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="detail-block">
      <h3>{passwordSet ? 'Password' : 'Choose a password'}</h3>
      <p className="muted">
        {passwordSet
          ? 'New devices need this password. Changing it does not sign out devices that are already in.'
          : 'New devices will need it to open the app. You only type it once on each one.'}
      </p>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <PasswordField label="New password (8 characters or more)" value={password} onChange={setPassword} isNew />
        <button type="submit" className="primary-btn" disabled={busy || !password || syncStatus === 'offline'}>
          {passwordSet ? 'Change password' : 'Save password'}
        </button>
      </form>
      {message ? <p className="note">{message}</p> : null}
      {error ? <p className="alert">{error}</p> : null}
    </section>
  )
}
