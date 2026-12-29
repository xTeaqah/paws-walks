import { useMemo, useState } from 'react'
import { fillAgreement } from '../data/agreement'
import { createId } from '../lib/ids'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import { SignaturePad } from '../components/SignaturePad'

export function AgreementSignScreen({
  clientId,
  onClose,
  onSigned,
}: {
  clientId: string
  onClose: () => void
  onSigned: () => void
}) {
  const { data, signAgreement } = useStore()
  const client = data.clients.find((item) => item.id === clientId)
  const template = data.agreementTemplate
  const filledBody = useMemo(
    () => (client ? fillAgreement(template.body, client, data.settings) : ''),
    [client, data.settings, template.body],
  )
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const [signerName, setSignerName] = useState(client?.name ?? '')
  const [signature, setSignature] = useState<string | null>(null)

  if (!client) {
    return (
      <Sheet title="Agreement" onClose={onClose}>
        <p>This client is no longer on file.</p>
      </Sheet>
    )
  }

  const requiredTicked = template.clauses
    .filter((clause) => clause.required)
    .every((clause) => ticks[clause.id])
  const canSign = requiredTicked && signerName.trim().length > 1 && Boolean(signature)

  return (
    <Sheet title="Client agreement" onClose={onClose}>
      <article className="agreement-doc">
        <p className="eyebrow">Version {template.version}</p>
        <h2>{template.title}</h2>
        <p className="muted">Please read this with {client.name}, then ask them to tick and sign.</p>
        <div className="agreement-body">{filledBody}</div>
      </article>

      <section className="detail-block">
        <h3>Please tick to confirm</h3>
        <div className="stack">
          {template.clauses.map((clause) => (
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
        onSubmit={(event) => {
          event.preventDefault()
          if (!canSign || !signature) return
          signAgreement({
            id: createId('ag'),
            clientId: client.id,
            templateVersion: template.version,
            title: template.title,
            body: filledBody,
            clauses: template.clauses.map((clause) => ({
              ...clause,
              ticked: Boolean(ticks[clause.id]),
            })),
            signerName: signerName.trim(),
            signatureDataUrl: signature,
            signedAt: new Date().toISOString(),
            clientName: client.name,
            clientEmail: client.email,
            clientPhone: client.phone,
          })
          onSigned()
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
          By signing, the client confirms they intend this electronic signature to agree to the document above.
        </p>
        <button type="submit" className="primary-btn" disabled={!canSign}>
          Save signed agreement
        </button>
        <button type="button" className="secondary-btn" onClick={onClose}>
          Sign later
        </button>
      </form>
    </Sheet>
  )
}
