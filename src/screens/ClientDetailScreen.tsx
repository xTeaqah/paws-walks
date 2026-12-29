import { agreementStatus, clientBalance, dogNames, mapsUrl, signedAgreementFor, telUrl } from '../lib/lookup'
import { formatDateTime, toISODate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { sortWalks } from '../lib/schedule'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import { WalkCard } from '../components/WalkCard'
import type { Overlay } from '../types'

export function ClientDetailScreen({
  id,
  onClose,
  onOpen,
}: {
  id: string
  onClose: () => void
  onOpen: (overlay: Overlay) => void
}) {
  const { data, deleteClient } = useStore()
  const client = data.clients.find((item) => item.id === id)

  if (!client) {
    return (
      <Sheet title="Client" onClose={onClose}>
        <p>This client is no longer on file.</p>
      </Sheet>
    )
  }

  const owed = clientBalance(data, client.id)
  const walks = sortWalks(
    data.walks.filter((walk) => walk.clientId === client.id && walk.date <= toISODate(new Date())),
  ).reverse()
  const status = agreementStatus(data, client.id)
  const signed = signedAgreementFor(data, client.id)

  return (
    <Sheet
      title={client.name}
      onClose={onClose}
      action={
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'client-form', id: client.id })}>
          Edit
        </button>
      }
    >
      <article className="hero-card slim">
        <p className="eyebrow">{dogNames(client)}</p>
        <h2>{formatMoney(client.rate, data.settings.currency)} / walk</h2>
        <p className="muted">{owed ? `${formatMoney(owed, data.settings.currency)} outstanding` : 'No unpaid walks'}</p>
        <div className="action-row">
          {client.phone ? (
            <a className="secondary-btn" href={telUrl(client.phone)}>
              Call
            </a>
          ) : null}
          {client.address ? (
            <a className="secondary-btn" href={mapsUrl(client.address)} target="_blank" rel="noreferrer">
              Maps
            </a>
          ) : null}
          <button
            type="button"
            className="primary-btn"
            onClick={() => onOpen({ type: 'walk-form', clientId: client.id })}
          >
            Book walk
          </button>
        </div>
      </article>

      <section className="detail-block">
        <h3>Service agreement</h3>
        {status === 'signed' && signed ? (
          <>
            <p>Signed by {signed.signerName}</p>
            <p className="muted">{formatDateTime(signed.signedAt)}</p>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => onOpen({ type: 'agreement-view', clientId: client.id })}
            >
              View signed copy
            </button>
          </>
        ) : (
          <>
            <p className={status === 'update' ? 'alert' : 'muted'}>
              {status === 'update'
                ? 'The agreement template has changed. Send a new signing link.'
                : status === 'pending'
                  ? 'A signing link has been created. Waiting for the customer to sign.'
                  : 'This client has not signed the service agreement yet.'}
            </p>
            <div className="action-row">
              {signed ? (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onOpen({ type: 'agreement-view', clientId: client.id })}
                >
                  View previous copy
                </button>
              ) : null}
              <button
                type="button"
                className="primary-btn"
                onClick={() => onOpen({ type: 'agreement-send', clientId: client.id })}
              >
                {status === 'pending' ? 'Show signing link' : 'Send signing link'}
              </button>
            </div>
          </>
        )}
      </section>

      <section className="detail-block">
        <h3>Contact</h3>
        <p>{client.phone || 'No phone'}</p>
        <p>{client.email || 'No email'}</p>
        <p>{client.address || 'No address'}</p>
      </section>

      <section className="detail-block">
        <h3>Access</h3>
        <p>{client.accessNotes || 'No access notes yet.'}</p>
      </section>

      <section className="detail-block">
        <h3>Emergency and vet</h3>
        <p>
          {client.emergencyName || 'No emergency contact'}
          {client.emergencyPhone ? ` · ${client.emergencyPhone}` : ''}
        </p>
        <p>
          {client.vetName || 'No vet'}
          {client.vetPhone ? ` · ${client.vetPhone}` : ''}
        </p>
      </section>

      {client.dogs.map((dog) => (
        <section key={dog.id} className="detail-block">
          <h3>
            {dog.name || 'Dog'} {dog.breed ? `· ${dog.breed}` : ''} {dog.age ? `· ${dog.age}` : ''}
          </h3>
          {dog.medical ? <p className="alert">Medical: {dog.medical}</p> : null}
          {dog.behavior ? <p>Behaviour: {dog.behavior}</p> : null}
          {dog.notes ? <p>{dog.notes}</p> : null}
        </section>
      ))}

      {client.notes ? (
        <section className="detail-block">
          <h3>Notes</h3>
          <p>{client.notes}</p>
        </section>
      ) : null}

      <section className="detail-block">
        <h3>Walk history</h3>
        <div className="stack">
          {walks.length ? (
            walks.slice(0, 8).map((walk) => (
              <WalkCard key={walk.id} walk={walk} showDate onOpen={(item) => onOpen({ type: 'walk', id: item.id })} />
            ))
          ) : (
            <p className="muted">No walks yet.</p>
          )}
        </div>
      </section>

      <button
        type="button"
        className="danger-btn"
        onClick={() => {
          if (confirm(`Remove ${client.name} and their walks?`)) {
            deleteClient(client.id)
            onClose()
          }
        }}
      >
        Delete client
      </button>
    </Sheet>
  )
}
