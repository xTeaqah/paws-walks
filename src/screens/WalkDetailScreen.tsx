import { useEffect, useRef, useState } from 'react'
import { deletePhoto, photoUrl, shareLink, uploadPhoto } from '../lib/device'
import { formatDayLabel, formatTime } from '../lib/dates'
import { dogNames, getClient, mapsUrl, publicLink, telUrl } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { visitTip } from '../lib/tips'
import { isDropIn, isMeet, visitTitle, visitWord, whoFor } from '../lib/visits'
import { useStore } from '../state/store'
import { PaymentForm } from '../components/PaymentForm'
import { Sheet } from '../components/Sheet'
import type { Overlay, Walk, WalkReport } from '../types'

const REPORT_ITEMS: { id: keyof WalkReport; label: string }[] = [
  { id: 'wee', label: 'Wee' },
  { id: 'poo', label: 'Poo' },
  { id: 'water', label: 'Water' },
  { id: 'treats', label: 'Treats' },
]

const DROP_IN_ITEMS: typeof REPORT_ITEMS = [
  { id: 'fed', label: 'Fed' },
  { id: 'play', label: 'Playtime' },
  { id: 'meds', label: 'Medication' },
]

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000))
  return (
    <strong className="timer">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </strong>
  )
}

export function WalkDetailScreen({
  id,
  onClose,
  onOpen,
}: {
  id: string
  onClose: () => void
  onOpen: (overlay: Overlay) => void
}) {
  const { data, saveWalk, deleteWalk, undoPayment } = useStore()
  const walk = data.walks.find((item) => item.id === id)
  const client = walk ? getClient(data, walk.clientId) : undefined
  const who = walk ? whoFor(data, walk) : undefined
  const current = useRef(walk)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    current.current = walk
  }, [walk])

  if (!walk) {
    return (
      <Sheet title="Visit" onClose={onClose}>
        <p>This visit is no longer on the schedule.</p>
      </Sheet>
    )
  }

  const change = (patch: Partial<Walk>) => {
    const next = { ...(current.current ?? walk), ...patch }
    current.current = next
    saveWalk(next)
  }

  const addPhotos = async (files: File[]) => {
    setBusy(true)
    setMessage('')
    try {
      for (const file of files) {
        const photoId = await uploadPhoto(file)
        change({ photoIds: [...(current.current?.photoIds ?? []), photoId] })
      }
    } catch {
      setMessage('A photo could not be uploaded. Check your signal and try again.')
    } finally {
      setBusy(false)
    }
  }

  const sendReport = async () => {
    const token = walk.reportToken ?? crypto.randomUUID()
    if (!walk.reportToken) change({ reportToken: token })
    const link = publicLink('report', token, data.settings.publicBaseUrl)
    const result = await shareLink(`${visitTitle(walk)} report`, `Here is how ${walk.guest && !walk.guest.dogs ? 'your dog' : dogNames(who)} got on today.`, link)
    if (result === 'copied') setMessage('Report link copied. Paste it into a message to your customer.')
  }

  const photos = walk.photoIds ?? []
  const tip = visitTip(data, walk.id)
  const settled = walk.payment === 'paid' || !walk.price

  return (
    <Sheet
      title={visitTitle(walk)}
      onClose={onClose}
      action={
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'walk-form', id: walk.id })}>
          Edit
        </button>
      }
    >
      <article className="hero-card">
        <p className="eyebrow">{formatDayLabel(walk.date)}</p>
        <h2>
          {formatTime(walk.startTime)} · {dogNames(who)}
        </h2>
        <p>{who?.name}</p>
        <p className="muted">
          {walk.durationMin} min {visitWord(walk)} · {walk.price ? formatMoney(walk.price, data.settings.currency) : 'Free'}
        </p>
        {client?.keyHeld ? <p className="note">You hold a key{client.keyLabel ? `: ${client.keyLabel}` : ''}</p> : null}
        {client?.accessNotes ? <p className="note">{client.accessNotes}</p> : null}
        <div className="action-row">
          {who?.phone ? (
            <a className="secondary-btn" href={telUrl(who.phone)}>
              Call
            </a>
          ) : null}
          {who?.address ? (
            <a className="secondary-btn" href={mapsUrl(who.address, data.settings.mapsApp)} target="_blank" rel="noreferrer">
              Directions
            </a>
          ) : null}
        </div>
      </article>

      {walk.status !== 'cancelled' && !isMeet(walk) ? (
        <label className="primary-btn file-btn wide gap-below">
          {busy ? 'Uploading…' : photos.length ? 'Add more photos' : 'Add photos'}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              event.target.value = ''
              if (files.length) void addPhotos(files)
            }}
          />
        </label>
      ) : null}
      {message && walk.status !== 'cancelled' && !isMeet(walk) ? <p className="alert">{message}</p> : null}

      {walk.status === 'cancelled' ? (
        <section className="detail-block">
          <h3>This {visitWord(walk)} is cancelled</h3>
          <button type="button" className="secondary-btn" onClick={() => change({ status: 'scheduled' })}>
            Put it back on the schedule
          </button>
        </section>
      ) : (
        <>
          <section className="detail-block">
            {walk.status === 'scheduled' && walk.startedAt ? (
              <p className="split-line">
                <span>{visitTitle(walk)} in progress</span>
                <Elapsed since={walk.startedAt} />
              </p>
            ) : (
              <h3>{walk.status === 'completed' ? `${visitTitle(walk)} done` : 'Ready to go?'}</h3>
            )}
            <div className="stack">
              {walk.status === 'scheduled' && !walk.startedAt ? (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => change({ startedAt: new Date().toISOString() })}
                >
                  Start {visitWord(walk)}
                </button>
              ) : null}
              {walk.status === 'scheduled' ? (
                <button
                  type="button"
                  className={walk.startedAt ? 'primary-btn' : 'secondary-btn'}
                  onClick={() =>
                    change({
                      status: 'completed',
                      ...(walk.startedAt ? { finishedAt: new Date().toISOString() } : {}),
                    })
                  }
                >
                  {walk.startedAt ? 'Finish' : 'Mark'} {visitWord(walk)}{walk.startedAt ? '' : ' done'}
                </button>
              ) : settled ? (
                <>
                  {walk.price || tip ? (
                    <p>
                      Paid {formatMoney(walk.price + (tip?.amount ?? 0), data.settings.currency)}
                      {tip ? `, including a ${formatMoney(tip.amount, data.settings.currency)} tip` : ''}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => onOpen({ type: 'tip-form', walkId: walk.id })}
                  >
                    {tip ? 'Change tip' : 'Add a tip'}
                  </button>
                  {walk.price ? (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => {
                        if (tip && !confirm('Mark this unpaid? Its tip is removed too.')) return
                        undoPayment(walk.id)
                      }}
                    >
                      Mark unpaid
                    </button>
                  ) : null}
                </>
              ) : (
                <PaymentForm walk={walk} />
              )}
            </div>
          </section>

          {isMeet(walk) ? (
            <section className="detail-block">
              <h3>Your notes</h3>
              <label className="form">
                Only you see these
                <textarea
                  value={walk.notes}
                  onChange={(event) => change({ notes: event.target.value })}
                  placeholder="Routine, temperament, what they need from you"
                />
              </label>
            </section>
          ) : (
          <section className="detail-block">
            <h3>Report card</h3>
            <div className="chip-row">
              {[...REPORT_ITEMS, ...(isDropIn(walk) ? DROP_IN_ITEMS : [])].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={Boolean(walk.report?.[item.id])}
                  onClick={() => {
                    const report = (current.current ?? walk).report
                    change({ report: { ...report, [item.id]: !report?.[item.id] } })
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {photos.length ? (
              <div className="photo-grid">
                {photos.map((photoId) => (
                  <button
                    key={photoId}
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => {
                      if (!confirm('Remove this photo?')) return
                      change({ photoIds: photos.filter((item) => item !== photoId) })
                      void deletePhoto(photoId).catch(() => {})
                    }}
                  >
                    <img src={photoUrl(photoId)} alt="From this visit" />
                  </button>
                ))}
              </div>
            ) : null}
            <div className="stack">
              <label className="secondary-btn file-btn">
                {busy ? 'Uploading…' : 'Add photos'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={busy}
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])]
                    event.target.value = ''
                    if (files.length) void addPhotos(files)
                  }}
                />
              </label>
              <label className="form">
                Notes for the owner
                <textarea
                  value={walk.notes}
                  onChange={(event) => change({ notes: event.target.value })}
                  placeholder={`How did the ${visitWord(walk)} go?`}
                />
              </label>
              <button type="button" className="primary-btn" disabled={busy} onClick={() => void sendReport()}>
                {walk.reportToken ? 'Share report again' : 'Send report to owner'}
              </button>
            </div>
            {message ? <p className="alert">{message}</p> : null}
          </section>
          )}
        </>
      )}

      <div className="stack">
        {walk.guest ? (
          <>
            <button
              type="button"
              className={isMeet(walk) && walk.status === 'completed' ? 'primary-btn' : 'secondary-btn'}
              onClick={() => onOpen({ type: 'client-form', fromVisit: walk.id })}
            >
              Save {walk.guest.name} as a client
            </button>
            <p className="muted">Do this to send them an agreement or an invoice, or to book regular visits.</p>
          </>
        ) : null}
        {client ? (
          <>
            <button type="button" className="secondary-btn" onClick={() => onOpen({ type: 'client', id: client.id })}>
              Open client profile
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => onOpen({ type: 'incident-form', clientId: client.id })}
            >
              Report an incident
            </button>
          </>
        ) : null}
        {walk.status === 'scheduled' ? (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              if (!confirm(`Cancel this ${visitWord(walk)}?`)) return
              deleteWalk(walk.id)
              onClose()
            }}
          >
            Cancel {visitWord(walk)}
          </button>
        ) : null}
      </div>
    </Sheet>
  )
}
