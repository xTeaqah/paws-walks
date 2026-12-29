import { agreementStatus, signedAgreementFor } from '../lib/lookup'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'

export function AgreementViewScreen({
  clientId,
  onClose,
  onResign,
}: {
  clientId: string
  onClose: () => void
  onResign: () => void
}) {
  const { data } = useStore()
  const client = data.clients.find((item) => item.id === clientId)
  const signed = signedAgreementFor(data, clientId)
  const status = agreementStatus(data, clientId)

  if (!client || !signed) {
    return (
      <Sheet title="Agreement" onClose={onClose}>
        <p>No signed agreement is on file for this client.</p>
      </Sheet>
    )
  }

  return (
    <Sheet title="Signed agreement" onClose={onClose}>
      <article className="agreement-doc">
        <p className="eyebrow">
          {status === 'update' ? 'Signed older version' : 'Signed'} · v{signed.templateVersion}
        </p>
        <h2>{signed.title}</h2>
        <p className="muted">
          {signed.signerName} · {new Date(signed.signedAt).toLocaleString()}
        </p>
        <div className="agreement-body">{signed.body}</div>
      </article>

      <section className="detail-block">
        <h3>Ticks</h3>
        <div className="stack">
          {signed.clauses.map((clause) => (
            <p key={clause.id}>
              {clause.ticked ? '☑' : '☐'} {clause.label}
            </p>
          ))}
        </div>
      </section>

      <section className="detail-block">
        <h3>Signature</h3>
        <p>{signed.signerName}</p>
        <img className="signature-image" src={signed.signatureDataUrl} alt={`Signature of ${signed.signerName}`} />
        <p className="muted">
          {signed.clientName}
          {signed.clientPhone ? ` · ${signed.clientPhone}` : ''}
          {signed.clientEmail ? ` · ${signed.clientEmail}` : ''}
        </p>
      </section>

      {status === 'update' ? (
        <button type="button" className="primary-btn" onClick={onResign}>
          Sign updated agreement
        </button>
      ) : null}
    </Sheet>
  )
}
