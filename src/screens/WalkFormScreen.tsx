import { useState } from 'react'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import { VisitTypeField } from '../components/VisitTypeField'
import { formatDateRange } from '../lib/dates'
import { holidayFor } from '../lib/holidays'
import type { Walk } from '../types'

export function WalkFormScreen({
  id,
  date,
  clientId,
  onClose,
}: {
  id?: string
  date?: string
  clientId?: string
  onClose: () => void
}) {
  const { data, newWalk, saveWalk } = useStore()
  const existing = data.walks.find((walk) => walk.id === id)
  const selectedClient = data.clients.find((client) => client.id === (existing?.clientId ?? clientId))
  const [walk, setWalk] = useState<Walk>(
    existing ??
      newWalk({
        date,
        clientId: clientId ?? data.clients[0]?.id,
        price: selectedClient?.rate ?? data.settings.defaultRate,
      }),
  )

  const away = holidayFor(data.holidays, walk.clientId, walk.date)

  const update = (patch: Partial<Walk>) => setWalk((current) => ({ ...current, ...patch }))

  return (
    <Sheet title={existing ? 'Edit visit' : 'Add visit'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!walk.clientId) return
          saveWalk(walk)
          onClose()
        }}
      >
        <label>
          Client
          <select
            value={walk.clientId}
            onChange={(event) => {
              const client = data.clients.find((item) => item.id === event.target.value)
              update({
                clientId: event.target.value,
                price: client?.rate ?? walk.price,
                visitType: client?.visitType,
              })
            }}
          >
            {data.clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        <VisitTypeField label="Type" value={walk.visitType} onChange={(visitType) => update({ visitType })} />
        <label>
          Date
          <input type="date" value={walk.date} onChange={(event) => update({ date: event.target.value })} />
        </label>
        {away ? (
          <p className="alert">
            {away.clientId ? 'This customer is away' : 'You are on holiday'} {formatDateRange(away.from, away.to)}. You can
            still book it.
          </p>
        ) : null}
        <label>
          Start time
          <input type="time" value={walk.startTime} onChange={(event) => update({ startTime: event.target.value })} />
        </label>
        <label>
          Duration (minutes)
          <input
            type="number"
            min="15"
            step="15"
            value={walk.durationMin}
            onChange={(event) => update({ durationMin: Number(event.target.value) })}
          />
        </label>
        <label>
          Price
          <input
            type="number"
            min="0"
            step="0.5"
            value={walk.price}
            onChange={(event) => update({ price: Number(event.target.value) })}
          />
        </label>
        <label>
          Notes
          <textarea value={walk.notes} onChange={(event) => update({ notes: event.target.value })} />
        </label>
        <button type="submit" className="primary-btn" disabled={!data.clients.length}>
          Save visit
        </button>
        {!data.clients.length ? <p className="muted">Add a client before booking a visit.</p> : null}
      </form>
    </Sheet>
  )
}
