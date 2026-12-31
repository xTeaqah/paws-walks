import { useState } from 'react'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import { VisitTypeField } from '../components/VisitTypeField'
import { formatDateRange } from '../lib/dates'
import { holidayFor } from '../lib/holidays'
import { getClient } from '../lib/lookup'
import { isMeet, visitWord } from '../lib/visits'
import type { Guest, VisitType, Walk } from '../types'

const NEW_GUEST: Guest = { name: '', dogs: '', phone: '', address: '' }

export function WalkFormScreen({
  id,
  date,
  clientId,
  meet = false,
  enquiryId,
  onClose,
}: {
  id?: string
  date?: string
  clientId?: string
  meet?: boolean
  enquiryId?: string
  onClose: () => void
}) {
  const { data, newWalk, saveWalk, enquiries, closeEnquiry } = useStore()
  const existing = data.walks.find((walk) => walk.id === id)
  const enquiry = enquiries.find((item) => item.id === enquiryId)
  const firstClient = data.clients[0]
  const [walk, setWalk] = useState<Walk>(() => {
    if (existing) return existing
    const client = getClient(data, clientId ?? firstClient?.id ?? '')
    const visit = newWalk({ date, clientId: client?.id, price: client?.rate })
    const guest = enquiry
      ? { name: enquiry.name, dogs: enquiry.dogs, phone: enquiry.phone, address: enquiry.area }
      : NEW_GUEST
    // A meet and greet is usually with someone who is not a client yet.
    if (meet) return { ...visit, visitType: 'meet', price: 0, clientId: '', guest, notes: enquiry?.message ?? '' }
    return client ? visit : { ...visit, guest: NEW_GUEST }
  })

  const away = holidayFor(data.holidays, walk.clientId, walk.date)

  const update = (patch: Partial<Walk>) => setWalk((current) => ({ ...current, ...patch }))
  const updateGuest = (patch: Partial<Guest>) =>
    setWalk((current) => ({ ...current, guest: { ...(current.guest ?? NEW_GUEST), ...patch } }))

  const chooseClient = (nextId: string) => {
    const client = getClient(data, nextId)
    update({
      clientId: nextId,
      guest: undefined,
      ...(isMeet(walk) ? {} : { price: client?.rate ?? walk.price, visitType: client?.visitType }),
    })
  }

  const chooseType = (visitType: VisitType | undefined) => {
    const usualPrice = getClient(data, walk.clientId)?.rate ?? data.settings.defaultRate
    update({
      visitType,
      price: visitType === 'meet' ? 0 : isMeet(walk) ? usualPrice : walk.price,
    })
  }

  return (
    <Sheet title={existing ? 'Edit visit' : isMeet(walk) ? 'Add meet and greet' : `Add one-time ${visitWord(walk)}`} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (walk.guest) {
            const { name, dogs, phone, address } = walk.guest
            if (!name.trim()) return
            const guest = { name: name.trim(), dogs: dogs.trim(), phone: phone.trim(), address: address.trim() }
            saveWalk({ ...walk, clientId: '', guest })
          } else {
            if (!walk.clientId) return
            saveWalk(walk)
          }
          if (enquiry) void closeEnquiry(enquiry.id).catch(() => {})
          onClose()
        }}
      >
        {firstClient ? (
          <div className="segmented" role="group" aria-label="Who is it for?">
            <button
              type="button"
              className={walk.guest ? '' : 'active'}
              aria-pressed={!walk.guest}
              onClick={() => {
                if (walk.guest) chooseClient(clientId ?? firstClient.id)
              }}
            >
              Saved client
            </button>
            <button
              type="button"
              className={walk.guest ? 'active' : ''}
              aria-pressed={Boolean(walk.guest)}
              onClick={() => {
                if (walk.guest) return
                update({ clientId: '', guest: NEW_GUEST, ...(isMeet(walk) ? {} : { price: data.settings.defaultRate }) })
              }}
            >
              Someone new
            </button>
          </div>
        ) : null}
        {walk.guest ? (
          <>
            <label>
              Their name
              <input value={walk.guest.name} onChange={(event) => updateGuest({ name: event.target.value })} required />
            </label>
            <label>
              Dog’s name (optional)
              <input value={walk.guest.dogs} onChange={(event) => updateGuest({ dogs: event.target.value })} />
            </label>
            <label>
              Phone (optional)
              <input
                value={walk.guest.phone}
                onChange={(event) => updateGuest({ phone: event.target.value })}
                inputMode="tel"
              />
            </label>
            <label>
              Address (optional)
              <input
                value={walk.guest.address}
                onChange={(event) => updateGuest({ address: event.target.value })}
                placeholder="Street, town and postcode"
              />
            </label>
          </>
        ) : (
          <label>
            Client
            <select value={walk.clientId} onChange={(event) => chooseClient(event.target.value)}>
              {data.clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <VisitTypeField label="Type" value={walk.visitType} allowMeet onChange={chooseType} />
        <label>
          Date
          <input type="date" value={walk.date} onChange={(event) => update({ date: event.target.value })} required />
        </label>
        {away ? (
          <p className="alert">
            {away.clientId ? 'This customer is away' : 'You are on holiday'} {formatDateRange(away.from, away.to)}. You can
            still book it.
          </p>
        ) : null}
        <label>
          Start time
          <input
            type="time"
            value={walk.startTime}
            onChange={(event) => update({ startTime: event.target.value })}
            required
          />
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
          {isMeet(walk) ? 'Price (leave at 0 if it is free)' : 'Price'}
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
        <button type="submit" className="primary-btn">
          Save {visitWord(walk)}
        </button>
      </form>
    </Sheet>
  )
}
