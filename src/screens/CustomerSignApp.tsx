import { useEffect, useState } from 'react'
import { SignaturePad } from '../components/SignaturePad'
import { fetchPublicInvite, submitPublicSignature } from '../lib/api'
import type { PublicInvite } from '../types'

export function CustomerSignApp({ token }: { token: string }) {
  const [invite, setInvite] = useState<PublicInvite | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const [signerName, setSignerName] = useState('')
  const [signature, setSignature] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetchPublicInvite(token)
      .then((next) => {
        setInvite(next)
        setSignerName(next.clientName)
        if (next.status === 'signed') setDone(true)
      })
      .catch((err: Error) => setError(err.message))
  }, [token])

  if (error) {
    return (
      <div className="app-shell customer-shell">
        <section className="screen">
          <h1>Link unavailable</h1>
          <p className="muted">{error}</p>
        </section>
      </div>
    )
  }

  if (!invite) {
    return (
      <div className="app-shell customer-shell">
        <section className="screen">
          <p className="muted">Loading agreement…</p>
        </section>
      </div>
    )
  }

  if (done) {
    return (
      <div className="app-shell customer-shell">
        <section className="screen">
          <p className="eyebrow">{invite.businessName}</p>
          <h1>Thank you</h1>
          <p>Your signed agreement has been sent back to {invite.businessName}.</p>
        </section>
      </div>
    )
  }

  const requiredTicked = invite.clauses
    .filter((clause) => clause.required)
    .every((clause) => ticks[clause.id])
  const canSign = requiredTicked && signerName.trim().length > 1 && Boolean(signature)

  return (
    <div className="app-shell customer-shell">
      <section className="screen">
        <article className="agreement-doc">
          <p className="eyebrow">{invite.businessName}</p>
          <h2>{invite.title}</h2>
          <p className="muted">Please read this agreement, tick the boxes, and sign below.</p>
          <div className="agreement-body">{invite.body}</div>
        </article>

        <section className="detail-block">
          <h3>Please tick to confirm</h3>
          <div className="stack">
            {invite.clauses.map((clause) => (
              <label key={clause.id} className="tick-row">
                <input
                  type="checkbox"
                  checked={Boolean(ticks[clause.id])}
                  onChange={(event) =>
                    setTicks((current) => ({ ...current, [clause.id]: event.target.checked }))
                  }
                />
                <span>
                  {clause.label}
                  {clause.required ? '' : ' (optional)'}
                </span>
              </label>
            ))}
          </div>
        </section>

        <form
          className="form"
          onSubmit={async (event) => {
            event.preventDefault()
            if (!canSign || !signature) return
            setSaving(true)
            try {
              await submitPublicSignature(token, {
                signerName: signerName.trim(),
                signatureDataUrl: signature,
                ticks,
              })
              setDone(true)
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not save signature')
            } finally {
              setSaving(false)
            }
          }}
        >
          <label>
            Full name
            <input
              value={signerName}
              onChange={(event) => setSignerName(event.target.value)}
              autoComplete="name"
            />
          </label>
          <div>
            <p className="sign-label">Signature</p>
            <SignaturePad onChange={setSignature} />
          </div>
          <p className="muted">
            By signing, you confirm you intend this electronic signature to agree to the document above.
          </p>
          <button type="submit" className="primary-btn" disabled={!canSign || saving}>
            {saving ? 'Sending…' : 'Sign and send'}
          </button>
        </form>
      </section>
    </div>
  )
}
