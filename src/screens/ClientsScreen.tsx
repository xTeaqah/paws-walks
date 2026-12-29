import { useMemo, useState } from 'react'
import { agreementStatus, clientBalance, dogNames } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { isDropIn } from '../lib/visits'
import { useStore } from '../state/store'
import type { Overlay } from '../types'

export function ClientsScreen({
  onOpen,
}: {
  onOpen: (overlay: Overlay) => void
}) {
  const { data } = useStore()
  const [query, setQuery] = useState('')
  const clients = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return data.clients
      .filter((client) => {
        if (!needle) return true
        const haystack = [
          client.name,
          client.address,
          client.phone,
          ...client.dogs.map((dog) => dog.name),
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(needle)
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [data.clients, query])

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <p className="eyebrow">People and pups</p>
          <h1>Clients</h1>
        </div>
        <button type="button" className="primary-btn compact" onClick={() => onOpen({ type: 'client-form' })}>
          Add
        </button>
      </header>

      <input
        className="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search name, dog, or street"
      />

      <div className="stack">
        {clients.length ? (
          clients.map((client) => {
            const owed = clientBalance(data, client.id)
            const status = agreementStatus(data, client.id)
            return (
              <button
                key={client.id}
                type="button"
                className="list-card"
                onClick={() => onOpen({ type: 'client', id: client.id })}
              >
                <strong>{client.name}</strong>
                <span>{dogNames(client)}</span>
                <span>{client.address || 'No address yet'}</span>
                <div className="tag-row">
                  {isDropIn(client) ? <em className="visit-tag">Drop-in</em> : null}
                  <em className={status === 'signed' ? 'signed' : 'owed'}>
                    {status === 'signed'
                      ? 'Agreement signed'
                      : status === 'pending'
                        ? 'Waiting for signature'
                        : status === 'update'
                          ? 'Agreement needs updating'
                          : 'Agreement unsigned'}
                  </em>
                  {owed > 0 ? (
                    <em className="owed">{formatMoney(owed, data.settings.currency)} owed</em>
                  ) : null}
                </div>
              </button>
            )
          })
        ) : (
          <article className="empty-card">
            <h2>No clients found</h2>
            <p className="muted">Add a client profile with dog notes, access details, and rates.</p>
          </article>
        )}
      </div>
    </section>
  )
}
