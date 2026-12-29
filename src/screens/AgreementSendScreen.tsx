import { useEffect, useState } from 'react'
import { fillAgreement } from '../data/agreement'
import { createInvite } from '../lib/api'
import { agreementLink, pendingInviteFor } from '../lib/lookup'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'

export function AgreementSendScreen({
  clientId,
  onClose,
  onSignHere,
}: {
  clientId: string
  onClose: () => void
  onSignHere: () => void
}) {
  const { data, saveInvite } = useStore()
  const client = data.clients.find((item) => item.id === clientId)
  const existing = pendingInviteFor(data, clientId)
  const [token, setToken] = useState(existing?.token ?? '')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  const makeLink = async () => {
    if (!client) return
    setBusy(true)
    setError('')
    try {
      const created = await createInvite({
        clientId: client.id,
        title: data.agreementTemplate.title,
        body: fillAgreement(data.agreementTemplate.body, client, data.settings),
        templateVersion: data.agreementTemplate.version,
        clauses: data.agreementTemplate.clauses,
        businessName: data.settings.businessName,
        clientName: client.name,
        clientEmail: client.email,
        clientPhone: client.phone,
      })
      saveInvite({
        clientId: client.id,
        token: created.token,
        createdAt: created.createdAt,
        status: 'pending',
      })
      setToken(created.token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create a signing link.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!token && client) void makeLink()
    // Create a link as soon as this screen opens for a new client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId])

  if (!client) {
    return (
      <Sheet title="Send agreement" onClose={onClose}>
        <p>This client is no longer on file.</p>
      </Sheet>
    )
  }

  const link = token ? agreementLink(token, data.settings.publicBaseUrl) : ''
  const localOnly = /localhost|127\.0\.0\.1/.test(link)

  const copyLink = async () => {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
  }

  const shareLink = async () => {
    if (!link) return
    if (navigator.share) {
      await navigator.share({
        title: `${data.settings.businessName} agreement`,
        text: `Please read and sign your dog walking agreement: ${link}`,
        url: link,
      })
      return
    }
    await copyLink()
  }

  return (
    <Sheet title="Send agreement" onClose={onClose}>
      <article className="hero-card slim">
        <p className="eyebrow">{client.name}</p>
        <h2>Customer signing link</h2>
        <p className="muted">
          Send this link so {client.name} can tick and sign on their own phone. The signed copy comes back here automatically.
        </p>
      </article>

      {link ? (
        <section className="detail-block">
          <h3>Link ready</h3>
          <p className="share-link">{link}</p>
          {localOnly ? (
            <p className="alert">
              This link uses localhost, so the customer cannot open it on their phone. Open the app from your network or hosted address, or set that address in Settings.
            </p>
          ) : null}
          <div className="stack">
            <button type="button" className="primary-btn" onClick={() => void shareLink()}>
              Share link
            </button>
            <button type="button" className="secondary-btn" onClick={() => void copyLink()}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <button type="button" className="secondary-btn" disabled={busy} onClick={() => void makeLink()}>
              Create new link
            </button>
            {client.phone ? (
              <a
                className="secondary-btn"
                href={`sms:${client.phone.replace(/[^\d+]/g, '')}&body=${encodeURIComponent(`Please read and sign your dog walking agreement: ${link}`)}`}
              >
                Text link
              </a>
            ) : null}
          </div>
        </section>
      ) : (
        <button type="button" className="primary-btn" disabled={busy} onClick={() => void makeLink()}>
          {busy ? 'Creating link…' : existing ? 'Show signing link' : 'Create signing link'}
        </button>
      )}

      {error ? <p className="alert">{error}</p> : null}

      <div className="stack" style={{ marginTop: 16 }}>
        <button type="button" className="secondary-btn" onClick={onSignHere}>
          Sign on this phone instead
        </button>
        <button type="button" className="text-btn" onClick={onClose}>
          Done
        </button>
      </div>
    </Sheet>
  )
}
