import { useState } from 'react'
import { addDays, formatDateRange, formatDayLabel, formatShortDate, formatTime, greetingForNow, toISODate } from '../lib/dates'
import { dogNames, getClient, mapsUrl, routeUrl, telUrl, vaccinationsDue } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { sortWalks } from '../lib/schedule'
import { tipTotal } from '../lib/tips'
import { isOwed, visitWord, whoFor } from '../lib/visits'
import { useStore } from '../state/store'
import { Icon } from '../components/Icon'
import { WalkCard } from '../components/WalkCard'
import type { CustomerRequest, Overlay } from '../types'

export function TodayScreen({
  onOpen,
}: {
  onOpen: (overlay: Overlay) => void
}) {
  const { data, passwordSet, requests, answerRequest, enquiries, closeEnquiry } = useStore()
  const [answering, setAnswering] = useState('')
  const [requestError, setRequestError] = useState('')
  const today = toISODate(new Date())
  const walks = sortWalks(data.walks.filter((walk) => walk.date === today && walk.status !== 'cancelled'))
  const remaining = walks.filter((walk) => walk.status === 'scheduled')
  const next = remaining[0]
  const dayOff = data.holidays.find((item) => !item.clientId && item.from <= today && today <= item.to)
  const nextClient = next ? whoFor(data, next) : undefined
  const owed = data.walks.filter(isOwed).reduce((sum, walk) => sum + walk.price, 0)
  const collectedToday = walks
    .filter((walk) => walk.status === 'completed')
    .reduce((sum, walk) => sum + walk.price, tipTotal(data.tips.filter((tip) => tip.date === today)))

  const stops = remaining.map((walk) => whoFor(data, walk)?.address ?? '').filter(Boolean)
  const vaccinations = vaccinationsDue(data, toISODate(addDays(new Date(), 30)))
  const needPhotos = walks.filter(
    (walk) => walk.status === 'completed' && walk.visitType !== 'meet' && !(walk.photoIds ?? []).length,
  )
  const contactMissing = !data.settings.contactPhone && !data.settings.contactEmail

  const answer = async (request: CustomerRequest, accept: boolean) => {
    setAnswering(request.id)
    setRequestError('')
    try {
      await answerRequest(request, accept)
    } catch {
      setRequestError('Your reply could not be sent. Check your signal and try again.')
    } finally {
      setAnswering('')
    }
  }

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <p className="eyebrow">{greetingForNow()}</p>
          <h1>{data.settings.businessName}</h1>
          <p className="muted">{formatDayLabel(today)}</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Settings"
          onClick={() => onOpen({ type: 'settings' })}
        >
          <Icon name="settings" size={22} />
        </button>
      </header>

      {contactMissing ? (
        <button type="button" className="alert sync-banner" onClick={() => onOpen({ type: 'settings' })}>
          <strong>Add a phone number or email.</strong> Enquiry and customer pages use it so people can reach you.
        </button>
      ) : null}

      {passwordSet === false ? (
        <button type="button" className="alert sync-banner" onClick={() => onOpen({ type: 'settings' })}>
          <strong>Choose a password.</strong> You will need it to open the app on another device.
        </button>
      ) : null}

      {requests.map((request) => {
        const from = getClient(data, request.clientId)
        const original = data.walks.find((walk) => walk.id === request.walkId)
        return (
          <article key={request.id} className="hero-card slim request-card">
            <p className="eyebrow">
              {request.type === 'book'
                ? `Wants a ${visitWord(from)}`
                : request.type === 'move'
                  ? `Wants to move a ${visitWord(original)}`
                  : 'Wants to cancel'}
            </p>
            <h2>{from?.name ?? 'Customer'}</h2>
            {request.type === 'move' && original ? (
              <p className="muted">
                From {formatShortDate(original.date)}, {formatTime(original.startTime)}
              </p>
            ) : null}
            <p>
              {formatDayLabel(request.date)}, {formatTime(request.startTime)}
            </p>
            {request.note ? <p className="note">{request.note}</p> : null}
            <div className="action-row">
              <button
                type="button"
                className="secondary-btn"
                disabled={answering === request.id}
                onClick={() => void answer(request, false)}
              >
                Decline
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={answering === request.id}
                onClick={() => void answer(request, true)}
              >
                Accept
              </button>
            </div>
          </article>
        )
      })}
      {requestError ? <p className="alert sync-banner">{requestError}</p> : null}

      {enquiries.map((enquiry) => (
        <article key={enquiry.id} className="hero-card slim request-card">
          <p className="eyebrow">New enquiry</p>
          <h2>{enquiry.name}</h2>
          <p className="muted">
            {[enquiry.dogs, enquiry.area].filter(Boolean).join(' · ') || 'No dog or area given'}
          </p>
          {enquiry.message ? <p className="note">{enquiry.message}</p> : null}
          <div className="action-row">
            {enquiry.phone ? (
              <a className="secondary-btn" href={telUrl(enquiry.phone)}>
                Call
              </a>
            ) : null}
            {enquiry.email ? (
              <a className="secondary-btn" href={`mailto:${enquiry.email}`}>
                Email
              </a>
            ) : null}
            <button
              type="button"
              className="secondary-btn"
              onClick={() => onOpen({ type: 'walk-form', meet: true, enquiryId: enquiry.id })}
            >
              Meet and greet
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={() => onOpen({ type: 'client-form', fromEnquiry: enquiry.id })}
            >
              Save as client
            </button>
          </div>
          <button
            type="button"
            className="text-btn"
            onClick={() =>
              void closeEnquiry(enquiry.id).catch(() => setRequestError('That enquiry could not be cleared. Try again.'))
            }
          >
            Done
          </button>
        </article>
      ))}

      {vaccinations.map(({ client, dog, due }) => (
        <button
          key={dog.id}
          type="button"
          className="alert sync-banner"
          onClick={() => onOpen({ type: 'client', id: client.id })}
        >
          <strong>{dog.name}:</strong> vaccinations {due < today ? 'were due' : 'due'} {formatShortDate(due)}
        </button>
      ))}

      <div className="stat-row">
        <article className="stat-card">
          <span>Left today</span>
          <strong>{remaining.length}</strong>
        </article>
        <article className="stat-card">
          <span>Earned</span>
          <strong>{formatMoney(collectedToday, data.settings.currency)}</strong>
        </article>
        <article className="stat-card">
          <span>Owed</span>
          <strong>{formatMoney(owed, data.settings.currency)}</strong>
        </article>
      </div>

      {next && nextClient ? (
        <article className="hero-card">
          <p className="eyebrow">Next {visitWord(next)}</p>
          <h2>{dogNames(nextClient)}</h2>
          <p>{nextClient.name}</p>
          <p className="muted">{nextClient.address}</p>
          {nextClient.accessNotes ? <p className="note">{nextClient.accessNotes}</p> : null}
          {nextClient.dogs.some((dog) => dog.medical) ? (
            <p className="alert">
              Medical: {nextClient.dogs.filter((dog) => dog.medical).map((dog) => `${dog.name}: ${dog.medical}`).join(' · ')}
            </p>
          ) : null}
          <div className="action-row">
            {nextClient.phone ? (
              <a className="secondary-btn" href={telUrl(nextClient.phone)}>
                Call
              </a>
            ) : null}
            {nextClient.address ? (
              <a className="secondary-btn" href={mapsUrl(nextClient.address, data.settings.mapsApp)} target="_blank" rel="noreferrer">
                Directions
              </a>
            ) : null}
            <button type="button" className="primary-btn" onClick={() => onOpen({ type: 'walk', id: next.id })}>
              {next.startedAt ? 'In progress' : 'Start'}
            </button>
          </div>
        </article>
      ) : (
        <article className="empty-card">
          <h2>{walks.length ? 'All done' : dayOff ? 'Enjoy your holiday' : 'Nothing booked today'}</h2>
          <p className="muted">
            {walks.length
              ? 'Nice work. Check Money if anyone still needs to pay.'
              : dayOff
                ? `Regular visits are off, ${formatDateRange(dayOff.from, dayOff.to)}.`
                : 'Add a visit or set up regular weekly ones.'}
          </p>
        </article>
      )}

      {needPhotos.map((walk) => {
        const who = whoFor(data, walk)
        return (
          <button
            key={walk.id}
            type="button"
            className="note sync-banner"
            onClick={() => onOpen({ type: 'walk', id: walk.id })}
          >
            <strong>Add photos for {dogNames(who)}.</strong> They will show on the owner’s page.
          </button>
        )
      })}

      <div className="section-head">
        <h2>Today’s visits</h2>
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'walk-form', date: today })}>
          Add
        </button>
      </div>

      <div className="stack">
        {stops.length > 1 ? (
          <a className="secondary-btn" href={routeUrl(stops, data.settings.mapsApp)} target="_blank" rel="noreferrer">
            Route for the {stops.length} visits left
          </a>
        ) : null}
        {walks.length ? (
          walks.map((walk) => (
            <WalkCard key={walk.id} walk={walk} onOpen={(item) => onOpen({ type: 'walk', id: item.id })} />
          ))
        ) : (
          <p className="muted">Nothing booked yet.</p>
        )}
      </div>
    </section>
  )
}
