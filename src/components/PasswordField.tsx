import { useState } from 'react'

export function PasswordField({
  label,
  value,
  onChange,
  isNew = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  isNew?: boolean
}) {
  const [shown, setShown] = useState(false)
  return (
    <>
      {/* Gives the phone's password manager a name to save the password under. */}
      <input type="text" autoComplete="username" value="Wags & Walks" readOnly hidden />
      <label>
        {label}
        <input
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          minLength={isNew ? 8 : undefined}
          maxLength={200}
          required
        />
      </label>
      <label className="tick-row">
        <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} />
        Show password
      </label>
    </>
  )
}
