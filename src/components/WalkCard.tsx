import { formatShortDate, formatTime } from '../lib/dates'
import { dogNames } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { visitTitle, whoFor } from '../lib/visits'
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
  const client = whoFor(data, walk)
  const statusLabel =
    walk.status === 'completed'
      ? walk.payment === 'paid'
        ? 'Paid'
        : walk.price
          ? 'Unpaid'
          : 'Done'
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
        {walk.visitType ? <em className="visit-tag">{visitTitle(walk)}</em> : null}
        <span>
          {showDate ? formatShortDate(walk.date) : (client?.name ?? 'Unknown client')}
        </span>
        {client?.address && !showDate ? <span>{client.address}</span> : null}
      </div>
      <div className="walk-price">{walk.price ? formatMoney(walk.price, data.settings.currency) : 'Free'}</div>
    </button>
  )
}
