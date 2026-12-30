import { useState } from 'react'
import { PaymentForm } from '../components/PaymentForm'
import { Sheet } from '../components/Sheet'
import { formatShortDate, toISODate } from '../lib/dates'
import { createId } from '../lib/ids'
import { formatMoney } from '../lib/money'
import { visitTipId } from '../lib/tips'
import { visitWord, whoFor } from '../lib/visits'
import { useStore } from '../state/store'
import type { Tip } from '../types'

export function PaymentScreen({ id, onClose }: { id: string; onClose: () => void }) {
  const { data } = useStore()
  const walk = data.walks.find((item) => item.id === id)
  return (
    <Sheet title="Payment" onClose={onClose}>
      {walk ? (
        <section className="detail-block">
          <h3>{whoFor(data, walk)?.name ?? 'Visit'}</h3>
          <p className="muted">
            {formatShortDate(walk.date)} {visitWord(walk)} · {formatMoney(walk.price, data.settings.currency)}
          </p>
          <PaymentForm walk={walk} onPaid={onClose} />
        </section>
      ) : (
        <p>This visit is no longer on the schedule.</p>
      )}
    </Sheet>
  )
}

export function TipFormScreen({ id, walkId, onClose }: { id?: string; walkId?: string; onClose: () => void }) {
  const { data, saveRecord, deleteRecord } = useStore()
  const existing = data.tips.find((item) => item.id === (walkId ? visitTipId(walkId) : id))
  const walk = data.walks.find((item) => item.id === (walkId ?? existing?.walkId))
  const [tip, setTip] = useState<Tip>(
    () =>
      existing ?? {
        id: walk ? visitTipId(walk.id) : createId('tp'),
        date: walk?.date ?? toISODate(new Date()),
        amount: 0,
        walkId: walk?.id,
        clientId: walk?.clientId || undefined,
        note: '',
      },
  )

  return (
    <Sheet title={existing ? 'Edit tip' : 'Add tip'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!(tip.amount > 0)) return
          saveRecord('tips', tip)
          onClose()
        }}
      >
        <label>
          Tip amount
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={tip.amount || ''}
            onChange={(event) => setTip({ ...tip, amount: Number(event.target.value) })}
            required
          />
        </label>
        {walk ? (
          <p className="note">
            From {whoFor(data, walk)?.name ?? 'a customer'}, for the {visitWord(walk)} on {formatShortDate(walk.date)}.
          </p>
        ) : (
          <label>
            Who gave it?
            <select
              value={tip.clientId ?? ''}
              onChange={(event) => setTip({ ...tip, clientId: event.target.value || undefined })}
            >
              <option value="">Someone else</option>
              {data.clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Date
          <input type="date" value={tip.date} onChange={(event) => setTip({ ...tip, date: event.target.value })} required />
        </label>
        <label>
          Note (optional)
          <input
            value={tip.note}
            onChange={(event) => setTip({ ...tip, note: event.target.value })}
            placeholder="Christmas tip"
          />
        </label>
        <button type="submit" className="primary-btn">
          Save tip
        </button>
        {existing ? (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              if (!confirm('Delete this tip?')) return
              deleteRecord('tips', existing.id)
              onClose()
            }}
          >
            Delete tip
          </button>
        ) : null}
      </form>
    </Sheet>
  )
}
