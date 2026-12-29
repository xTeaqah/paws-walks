import { formatShortDate, formatTime } from '../lib/dates'
import { dogNames, getClient } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { isDropIn } from '../lib/visits'
import { useStore } from '../state/store'
import type { Walk } from '../types'

export function WalkCard({
  walk,
  showDate = false,
  onOpen,
}: {
  walk: Walk
  showDate?: boolean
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
        {isDropIn(walk) ? <em className="visit-tag">Drop-in</em> : null}
        <span>
          {showDate ? formatShortDate(walk.date) : (client?.name ?? 'Unknown client')}
        </span>
        {client?.address && !showDate ? <span>{client.address}</span> : null}
      </div>
      <div className="walk-price">{formatMoney(walk.price, data.settings.currency)}</div>
    </button>
  )
}
