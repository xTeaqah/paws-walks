import { useState } from 'react'
import { WEEKDAYS_LONG } from '../lib/dates'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import { VisitTypeField } from '../components/VisitTypeField'
import type { RecurringWalk } from '../types'

export function RecurringFormScreen({
  id,
  onClose,
}: {
  id?: string
  onClose: () => void
}) {
  const { data, newRecurring, saveRecurring, deleteRecurring } = useStore()
  const existing = data.recurring.find((item) => item.id === id)
  const [item, setItem] = useState<RecurringWalk>(existing ?? newRecurring())

  const update = (patch: Partial<RecurringWalk>) => setItem((current) => ({ ...current, ...patch }))

  return (
    <Sheet title={existing ? 'Edit regular visit' : 'Regular visit'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!item.clientId) return
          saveRecurring(item)
          onClose()
        }}
      >
        <label>
          Client
          <select
            value={item.clientId}
            onChange={(event) => {
              const client = data.clients.find((entry) => entry.id === event.target.value)
              update({
                clientId: event.target.value,
                price: client?.rate ?? item.price,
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
        <VisitTypeField label="Type" value={item.visitType} onChange={(visitType) => update({ visitType })} />
        <label>
          Weekday
          <select
            value={item.weekday}
            onChange={(event) => update({ weekday: Number(event.target.value) })}
          >
            {WEEKDAYS_LONG.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Start time
          <input type="time" value={item.startTime} onChange={(event) => update({ startTime: event.target.value })} />
        </label>
        <label>
          Duration (minutes)
          <input
            type="number"
            min="15"
            step="15"
            value={item.durationMin}
            onChange={(event) => update({ durationMin: Number(event.target.value) })}
          />
        </label>
        <label>
          Price
          <input
            type="number"
            min="0"
            step="0.5"
            value={item.price}
            onChange={(event) => update({ price: Number(event.target.value) })}
          />
        </label>
        <button type="submit" className="primary-btn" disabled={!data.clients.length}>
          Save regular visit
        </button>
        {existing ? (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              deleteRecurring(existing.id)
              onClose()
            }}
          >
            Remove regular visit
          </button>
        ) : null}
      </form>
    </Sheet>
  )
}
