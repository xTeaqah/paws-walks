import { useState } from 'react'
import { createId } from '../lib/ids'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import { VisitTypeField } from '../components/VisitTypeField'
import { toISODate } from '../lib/dates'
import { isMeet, splitDogNames, visitsToSwitch, visitWord } from '../lib/visits'
import type { Client, Dog } from '../types'

export function ClientFormScreen({
  id,
  fromVisit,
  fromEnquiry,
  onClose,
  onSaved,
}: {
  id?: string
  /** A visit booked for someone new, who is now being saved as a client. */
  fromVisit?: string
  /** An enquiry from the public page, who is now being saved as a client. */
  fromEnquiry?: string
  onClose: () => void
  onSaved: (clientId: string, isNew: boolean) => void
}) {
  const { data, newClient, saveClient, saveWalk, enquiries, closeEnquiry } = useStore()
  const existing = data.clients.find((client) => client.id === id)
  const visit = data.walks.find((walk) => walk.id === fromVisit)
  const enquiry = enquiries.find((item) => item.id === fromEnquiry)
  const [client, setClient] = useState<Client>(() => {
    if (existing) return existing
    const blank = newClient()
    if (enquiry) {
      const named = splitDogNames(enquiry.dogs).map((dog) => ({ ...blank.dogs[0], id: createId('dg'), name: dog }))
      return {
        ...blank,
        name: enquiry.name,
        phone: enquiry.phone,
        email: enquiry.email,
        address: enquiry.area,
        notes: enquiry.message,
        dogs: named.length ? named : blank.dogs,
      }
    }
    if (!visit?.guest) return blank
    const { name, phone, address, dogs } = visit.guest
    const named = splitDogNames(dogs).map((dog) => ({ ...blank.dogs[0], id: createId('dg'), name: dog }))
    return {
      ...blank,
      name,
      phone,
      address,
      notes: isMeet(visit) ? visit.notes : '',
      dogs: named.length ? named : blank.dogs,
    }
  })

  const typeChanged = Boolean(existing) && existing?.visitType !== client.visitType
  const switching = typeChanged ? visitsToSwitch(data, client.id, client.visitType, toISODate(new Date())).length : 0

  const update = (patch: Partial<Client>) => setClient((current) => ({ ...current, ...patch }))
  const updateDog = (dogId: string, patch: Partial<Dog>) =>
    setClient((current) => ({
      ...current,
      dogs: current.dogs.map((dog) => (dog.id === dogId ? { ...dog, ...patch } : dog)),
    }))

  return (
    <Sheet title={existing ? 'Edit client' : 'New client'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!client.name.trim()) return
          const saved = {
            ...client,
            dogs: client.dogs.filter((dog) => dog.name.trim()),
          }
          saveClient(saved)
          if (visit?.guest) saveWalk({ ...visit, clientId: saved.id, guest: undefined })
          if (enquiry) void closeEnquiry(enquiry.id).catch(() => {})
          onSaved(saved.id, !existing)
        }}
      >
        <label>
          Client name
          <input value={client.name} onChange={(event) => update({ name: event.target.value })} required />
        </label>
        <label>
          Phone
          <input value={client.phone} onChange={(event) => update({ phone: event.target.value })} inputMode="tel" />
        </label>
        <label>
          Email
          <input value={client.email} onChange={(event) => update({ email: event.target.value })} inputMode="email" />
        </label>
        <label>
          Address
          <input
            value={client.address}
            onChange={(event) => update({ address: event.target.value })}
            placeholder="Street, town and postcode"
          />
        </label>
        <label>
          Access notes
          <textarea
            value={client.accessNotes}
            onChange={(event) => update({ accessNotes: event.target.value })}
            placeholder="Lockbox, gate code, where the lead lives"
          />
        </label>
        <label className="tick-row">
          <input
            type="checkbox"
            checked={Boolean(client.keyHeld)}
            onChange={(event) => update({ keyHeld: event.target.checked })}
          />
          <span>I hold a key for this client</span>
        </label>
        {client.keyHeld ? (
          <label>
            Key tag or where it is kept
            <input value={client.keyLabel ?? ''} onChange={(event) => update({ keyLabel: event.target.value })} />
          </label>
        ) : null}
        <VisitTypeField
          label="Usual visit"
          value={client.visitType}
          onChange={(visitType) => update({ visitType })}
        />
        {typeChanged ? (
          <p className="note">
            {switching
              ? `${switching} upcoming ${switching === 1 ? 'visit' : 'visits'} and any regular bookings will change to ${visitWord(client)}s.`
              : `New visits will be ${visitWord(client)}s.`}{' '}
            Prices already booked stay the same. Finished visits do not change.
          </p>
        ) : null}
        <label>
          Price per {visitWord(client)}
          <input
            type="number"
            min="0"
            step="0.5"
            value={client.rate}
            onChange={(event) => update({ rate: Number(event.target.value) })}
          />
        </label>
        <label>
          Emergency contact
          <input
            value={client.emergencyName}
            onChange={(event) => update({ emergencyName: event.target.value })}
          />
        </label>
        <label>
          Emergency phone
          <input
            value={client.emergencyPhone}
            onChange={(event) => update({ emergencyPhone: event.target.value })}
            inputMode="tel"
          />
        </label>
        <label>
          Vet
          <input value={client.vetName} onChange={(event) => update({ vetName: event.target.value })} />
        </label>
        <label>
          Vet phone
          <input value={client.vetPhone} onChange={(event) => update({ vetPhone: event.target.value })} inputMode="tel" />
        </label>
        <label>
          Notes
          <textarea value={client.notes} onChange={(event) => update({ notes: event.target.value })} />
        </label>

        <div className="section-head">
          <h2>Dogs</h2>
          <button
            type="button"
            className="text-btn"
            onClick={() =>
              setClient((current) => ({
                ...current,
                dogs: [
                  ...current.dogs,
                  { id: createId('dg'), name: '', breed: '', age: '', medical: '', behavior: '', notes: '' },
                ],
              }))
            }
          >
            Add dog
          </button>
        </div>

        {client.dogs.map((dog, index) => (
          <fieldset key={dog.id} className="dog-fields">
            <legend>Dog {index + 1}</legend>
            <label>
              Name
              <input value={dog.name} onChange={(event) => updateDog(dog.id, { name: event.target.value })} />
            </label>
            <label>
              Breed
              <input value={dog.breed} onChange={(event) => updateDog(dog.id, { breed: event.target.value })} />
            </label>
            <label>
              Age
              <input value={dog.age} onChange={(event) => updateDog(dog.id, { age: event.target.value })} />
            </label>
            <label>
              Vaccinations due
              <input
                type="date"
                value={dog.vaccinationDue ?? ''}
                onChange={(event) => updateDog(dog.id, { vaccinationDue: event.target.value })}
              />
            </label>
            <label>
              Microchip number
              <input
                inputMode="numeric"
                value={dog.microchip ?? ''}
                onChange={(event) => updateDog(dog.id, { microchip: event.target.value })}
              />
            </label>
            <label>
              Medical
              <textarea value={dog.medical} onChange={(event) => updateDog(dog.id, { medical: event.target.value })} />
            </label>
            <label>
              Behaviour
              <textarea value={dog.behavior} onChange={(event) => updateDog(dog.id, { behavior: event.target.value })} />
            </label>
          </fieldset>
        ))}

        <button type="submit" className="primary-btn">
          Save client
        </button>
      </form>
    </Sheet>
  )
}
