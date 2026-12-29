import { useState } from 'react'
import { Sheet } from '../components/Sheet'
import { formatDayLabel, formatTime, toISODate } from '../lib/dates'
import { holidayEffect } from '../lib/holidays'
import { createId } from '../lib/ids'
import { getClient } from '../lib/lookup'
import { sortWalks } from '../lib/schedule'
import { useStore } from '../state/store'
import type { Holiday } from '../types'

export function HolidayFormScreen({ id, date, onClose }: { id?: string; date?: string; onClose: () => void }) {
  const { data, saveRecord, deleteRecord } = useStore()
  const existing = data.holidays.find((item) => item.id === id)
  const start = date ?? toISODate(new Date())
  const [holiday, setHoliday] = useState<Holiday>(
    existing ?? { id: createId('hl'), from: start, to: start, note: '' },
  )
  const { regular, oneOffs } = holidayEffect(data, holiday)

  return (
    <Sheet title={existing ? 'Edit holiday' : 'Add holiday'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!holiday.from || holiday.to < holiday.from) return
          saveRecord('holidays', holiday)
          onClose()
        }}
      >
        <label>
          Who is away?
          <select
            value={holiday.clientId ?? ''}
            onChange={(event) => setHoliday({ ...holiday, clientId: event.target.value || undefined })}
          >
            <option value="">Me (everyone's regular visits)</option>
            {data.clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          First day away
          <input
            type="date"
            value={holiday.from}
            onChange={(event) => {
              const from = event.target.value
              setHoliday({ ...holiday, from, to: holiday.to < from ? from : holiday.to })
            }}
            required
          />
        </label>
        <label>
          Last day away
          <input
            type="date"
            min={holiday.from}
            value={holiday.to}
            onChange={(event) => setHoliday({ ...holiday, to: event.target.value })}
            required
          />
        </label>
        <label>
          Note (optional, only you see this)
          <input
            value={holiday.note}
            onChange={(event) => setHoliday({ ...holiday, note: event.target.value })}
            placeholder="Spain"
          />
        </label>
        <p className="muted">
          {regular
            ? `${regular} regular ${regular === 1 ? 'visit comes' : 'visits come'} off the schedule. Deleting the holiday puts ${regular === 1 ? 'it' : 'them'} back.`
            : 'No regular visits fall on these days.'}
        </p>
        {oneOffs.length ? (
          <div className="alert">
            <strong>
              {oneOffs.length === 1 ? 'This one-off visit stays booked.' : 'These one-off visits stay booked.'}
            </strong>{' '}
            Move or cancel {oneOffs.length === 1 ? 'it' : 'them'} on the schedule if you need to.
            {sortWalks(oneOffs).map((walk) => (
              <div key={walk.id}>
                {formatDayLabel(walk.date)}, {formatTime(walk.startTime)} · {getClient(data, walk.clientId)?.name}
              </div>
            ))}
          </div>
        ) : null}
        <button type="submit" className="primary-btn">
          Save holiday
        </button>
        {existing ? (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              if (!confirm('Delete this holiday? Regular visits on those days go back on the schedule.')) return
              deleteRecord('holidays', existing.id)
              onClose()
            }}
          >
            Delete holiday
          </button>
        ) : null}
      </form>
    </Sheet>
  )
}
