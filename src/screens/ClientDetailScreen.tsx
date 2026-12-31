import { useState } from 'react'
import { shareLink } from '../lib/device'
import {
  agreementStatus,
  clientBalance,
  dogNames,
  mapsUrl,
  publicLink,
  signedAgreementFor,
  telUrl,
  walksToInvoice,
} from '../lib/lookup'
import { formatDateTime, formatShortDate, toISODate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { sortWalks } from '../lib/schedule'
import { visitWord } from '../lib/visits'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import { WalkCard } from '../components/WalkCard'
import { PortalPublic } from './PublicPages'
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
  const { data, deleteClient, saveClient } = useStore()
  const [linkCopied, setLinkCopied] = useState(false)
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState('')
  const [viewing, setViewing] = useState('')
  const client = data.clients.find((item) => item.id === id)

  if (!client) {
    return (
      <Sheet title="Client" onClose={onClose}>
        <p>This client is no longer on file.</p>
      </Sheet>
    )
  }

  const today = toISODate(new Date())
  const owed = clientBalance(data, client.id)
  const history = sortWalks(
    data.walks.filter((walk) => walk.clientId === client.id && walk.date <= today),
  ).reverse()
  const status = agreementStatus(data, client.id)
  const signed = signedAgreementFor(data, client.id)
  const incidents = data.incidents.filter((item) => item.clientId === client.id)

  const pageLink = client.portalToken ? publicLink('portal', client.portalToken, data.settings.publicBaseUrl) : ''

  const ensurePage = () => {
    const token = client.portalToken ?? crypto.randomUUID()
    if (!client.portalToken) saveClient({ ...client, portalToken: token })
    return { token, link: publicLink('portal', token, data.settings.publicBaseUrl) }
  }

  const waitForPage = async (token: string) => {
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const response = await fetch(`/api/public/portal/${token}`)
      if (response.ok) return
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    throw new Error('Their page is not ready yet. Check the signal and try again.')
  }

  const sharePortal = async () => {
    const { link } = ensurePage()
    const result = await shareLink(
      `${dogNames(client)} · ${data.settings.businessName}`,
      `See ${dogNames(client)}’s walks, photos and bill here:`,
      link,
    )
    setLinkCopied(result === 'copied')
  }

  const viewPortal = async () => {
    setOpening(true)
    setOpenError('')
    try {
      const { token } = ensurePage()
      await waitForPage(token)
      setViewing(token)
    } catch (reason) {
      setOpenError(reason instanceof Error ? reason.message : 'Their page could not be opened.')
    } finally {
      setOpening(false)
    }
  }

  if (viewing) {
    return (
      <Sheet title="What they see" onClose={() => setViewing('')}>
        <PortalPublic token={viewing} />
      </Sheet>
    )
  }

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
        <h2>{formatMoney(client.rate, data.settings.currency)} / {visitWord(client)}</h2>
        <p className="muted">{owed ? `${formatMoney(owed, data.settings.currency)} outstanding` : 'Nothing unpaid'}</p>
        <div className="action-row">
          {client.phone ? (
            <a className="secondary-btn" href={telUrl(client.phone)}>
              Call
            </a>
          ) : null}
          {client.address ? (
            <a className="secondary-btn" href={mapsUrl(client.address, data.settings.mapsApp)} target="_blank" rel="noreferrer">
              Directions
            </a>
          ) : null}
          <button
            type="button"
            className="primary-btn"
            onClick={() => onOpen({ type: 'walk-form', clientId: client.id })}
          >
            Book {visitWord(client)}
          </button>
        </div>
      </article>

      {walksToInvoice(data, client.id).length ? (
        <button
          type="button"
          className="secondary-btn wide gap-below"
          onClick={() => onOpen({ type: 'invoice-form', clientId: client.id })}
        >
          Create invoice
        </button>
      ) : null}

      <section className="detail-block">
        <h3>Their page</h3>
        <p className="muted">
          Send {client.name} this private link. They can see {dogNames(client)}’s walks, the photos, and what is owed.
        </p>
        {pageLink ? <p className="share-link">{pageLink}</p> : null}
        <button type="button" className="secondary-btn" disabled={opening} onClick={() => void viewPortal()}>
          {opening ? 'Opening…' : 'View their page'}
        </button>
        <button type="button" className="primary-btn" disabled={opening} onClick={() => void sharePortal()}>
          {linkCopied ? 'Link copied' : 'Send their page'}
        </button>
        {openError ? <p className="alert">{openError}</p> : null}
        {client.portalToken ? (
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              if (confirm('Turn off this link? Anyone who has it will lose access.')) {
                saveClient({ ...client, portalToken: undefined })
                setLinkCopied(false)
              }
            }}
          >
            Turn off link
          </button>
        ) : null}
      </section>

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
        {client.keyHeld ? <p className="note">You hold a key{client.keyLabel ? `: ${client.keyLabel}` : ''}</p> : null}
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
          {dog.vaccinationDue ? (
            <p className={dog.vaccinationDue <= today ? 'alert' : undefined}>
              Vaccinations {dog.vaccinationDue <= today ? 'were due' : 'due'} {formatShortDate(dog.vaccinationDue)}{' '}
              {dog.vaccinationDue.slice(0, 4)}
            </p>
          ) : null}
          {dog.microchip ? <p className="muted">Microchip {dog.microchip}</p> : null}
        </section>
      ))}

      {client.notes ? (
        <section className="detail-block">
          <h3>Notes</h3>
          <p>{client.notes}</p>
        </section>
      ) : null}

      <section className="detail-block">
        <h3>Incidents</h3>
        {incidents.length ? (
          <div className="stack">
            {incidents.map((item) => (
              <button
                key={item.id}
                type="button"
                className="list-card flat"
                onClick={() => onOpen({ type: 'incident-form', id: item.id })}
              >
                <strong>{formatShortDate(item.date)}</strong>
                <span>{item.description}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="muted">Nothing recorded.</p>
        )}
        <button
          type="button"
          className="secondary-btn"
          onClick={() => onOpen({ type: 'incident-form', clientId: client.id })}
        >
          Report an incident
        </button>
      </section>

      <section className="detail-block">
        <h3>Visit history</h3>
        <div className="stack">
          {history.length ? (
            history.slice(0, 8).map((walk) => (
              <WalkCard key={walk.id} walk={walk} showDate onOpen={(item) => onOpen({ type: 'walk', id: item.id })} />
            ))
          ) : (
            <p className="muted">No visits yet.</p>
          )}
        </div>
      </section>

      <button
        type="button"
        className="danger-btn"
        onClick={() => {
          if (confirm(`Remove ${client.name} and their visits?`)) {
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
