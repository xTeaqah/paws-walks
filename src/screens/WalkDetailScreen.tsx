import { formatDayLabel, formatTime } from '../lib/dates'
import { dogNames, getClient, mapsUrl, telUrl } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import type { Overlay } from '../types'

export function WalkDetailScreen({
  id,
  onClose,
  onOpen,
}: {
  id: string
  onClose: () => void
  onOpen: (overlay: Overlay) => void
}) {
  const { data, saveWalk, deleteWalk } = useStore()
  const walk = data.walks.find((item) => item.id === id)
  const client = walk ? getClient(data, walk.clientId) : undefined

  if (!walk) {
    return (
      <Sheet title="Walk" onClose={onClose}>
        <p>This walk is no longer on the schedule.</p>
      </Sheet>
    )
  }

  return (
    <Sheet
      title="Walk"
      onClose={onClose}
      action={
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'walk-form', id: walk.id })}>
          Edit
        </button>
      }
    >
      <article className="hero-card">
        <p className="eyebrow">{formatDayLabel(walk.date)}</p>
        <h2>
          {formatTime(walk.startTime)} · {dogNames(client)}
        </h2>
        <p>{client?.name}</p>
        <p className="muted">
          {walk.durationMin} min · {formatMoney(walk.price, data.settings.currency)}
        </p>
        {client?.accessNotes ? <p className="note">{client.accessNotes}</p> : null}
        <div className="action-row">
          {client?.phone ? (
            <a className="secondary-btn" href={telUrl(client.phone)}>
              Call
            </a>
          ) : null}
          {client?.address ? (
            <a className="secondary-btn" href={mapsUrl(client.address)} target="_blank" rel="noreferrer">
              Maps
            </a>
          ) : null}
        </div>
      </article>

      <div className="stack">
        {walk.status !== 'completed' ? (
          <button
            type="button"
            className="primary-btn"
            onClick={() => saveWalk({ ...walk, status: 'completed' })}
          >
            Mark walk done
          </button>
        ) : (
          <button
            type="button"
            className="primary-btn"
            onClick={() => saveWalk({ ...walk, payment: walk.payment === 'paid' ? 'unpaid' : 'paid' })}
          >
            {walk.payment === 'paid' ? 'Mark unpaid' : 'Mark paid'}
          </button>
        )}
        {client ? (
          <button type="button" className="secondary-btn" onClick={() => onOpen({ type: 'client', id: client.id })}>
            Open client profile
          </button>
        ) : null}
        <label className="form">
          Walk notes
          <textarea
            value={walk.notes}
            onChange={(event) => saveWalk({ ...walk, notes: event.target.value })}
            placeholder="How did the walk go?"
          />
        </label>
        <button
          type="button"
          className="danger-btn"
          onClick={() => {
            deleteWalk(walk.id)
            onClose()
          }}
        >
          Cancel walk
        </button>
      </div>
    </Sheet>
  )
}
