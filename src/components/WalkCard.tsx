import { formatShortDate, formatTime } from '../lib/dates'
import { dogNames, getClient } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { useStore } from '../state/store'
import type { Walk } from '../types'

export function WalkCard({
  walk,
  onOpen,
}: {
  walk: Walk
  onOpen: (walk: Walk) => void
}) {
  const { data } = useStore()
  const client = getClient(data, walk.clientId)
  const statusLabel =
    walk.status === 'completed'
      ? walk.payment === 'paid'
        ? 'Paid'
        : 'Unpaid'
      : walk.status === 'cancelled'
        ? 'Cancelled'
        : `${walk.durationMin} min`

  return (
    <button type="button" className="walk-card" onClick={() => onOpen(walk)}>
      <div className="walk-time">
        <strong>{formatTime(walk.startTime)}</strong>
        <span>{statusLabel}</span>
      </div>
      <div className="walk-body">
        <strong>{dogNames(client)}</strong>
        <span>
          {formatShortDate(walk.date)} · {client?.name ?? 'Unknown client'}
        </span>
        <span className="muted">{client?.address}</span>
      </div>
      <div className="walk-price">{formatMoney(walk.price, data.settings.currency)}</div>
    </button>
  )
}
