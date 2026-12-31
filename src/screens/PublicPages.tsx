import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { request } from '../lib/api'
import { photoUrl } from '../lib/device'
import { formatDateRange, formatDayLabel, formatShortDate, formatTime, toISODate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { isDropIn, visitTitle, visitWord } from '../lib/visits'
import type { CurrencyCode, InvoiceLine, VisitType, WalkReport } from '../types'

// Pages customers open from a link. They only ever receive what the server chooses to send.

function usePublic<T>(path: string) {
  const [page, setPage] = useState<T | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(
    () =>
      request<T>(path)
        .then(setPage)
        .catch((reason: Error) => setError(reason.message)),
    [path],
  )
  useEffect(() => {
    void load()
  }, [load])
  return { page, error, reload: load }
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell customer-shell">
      <section className="screen">{children}</section>
    </div>
  )
}

function Waiting({ error }: { error: string }) {
  return (
    <Shell>
      {error ? (
        <article className="empty-card">
          <h2>Link unavailable</h2>
          <p className="muted">{error}</p>
        </article>
      ) : (
        <p className="muted">Loading…</p>
      )}
    </Shell>
  )
}

interface InvoicePage {
  number: string
  issuedDate: string
  dueDate: string
  status: 'sent' | 'paid'
  lines: InvoiceLine[]
  total: number
  clientName: string
  businessName: string
  currency: CurrencyCode
  paymentDetails: string
  paymentLink: string
}

export function InvoicePublic({ token }: { token: string }) {
  const { page, error } = usePublic<InvoicePage>(`/api/public/invoice/${token}`)
  if (!page) return <Waiting error={error} />
  const money = (amount: number) => formatMoney(amount, page.currency)
  const paid = page.status === 'paid'
  return (
    <Shell>
      <header className="screen-header">
        <div>
          <p className="eyebrow">{page.businessName}</p>
          <h1>Invoice {page.number}</h1>
          <p className="muted">For {page.clientName}</p>
        </div>
      </header>
      <article className="hero-card">
        <p className="eyebrow">{paid ? 'Paid, thank you' : `Due ${formatDayLabel(page.dueDate)}`}</p>
        <h2>{money(page.total)}</h2>
        <p className="muted">Issued {formatDayLabel(page.issuedDate)}</p>
        {!paid && page.paymentLink.startsWith('https://') ? (
          <div className="action-row">
            <a className="primary-btn" href={page.paymentLink} target="_blank" rel="noreferrer">
              Pay now
            </a>
          </div>
        ) : null}
      </article>
      <section className="detail-block">
        <h3>Visits</h3>
        {page.lines.map((line, index) => (
          <p key={index} className="split-line">
            <span>
              {formatShortDate(line.date)} · {line.description}
            </span>
            <strong>{money(line.amount)}</strong>
          </p>
        ))}
      </section>
      {!paid && page.paymentDetails ? (
        <section className="detail-block">
          <h3>How to pay</h3>
          <p className="pre-line">{page.paymentDetails}</p>
          <p className="muted">Please use {page.number} as the reference.</p>
        </section>
      ) : null}
      <button type="button" className="secondary-btn wide no-print" onClick={() => window.print()}>
        Print or save as PDF
      </button>
    </Shell>
  )
}

interface ReportPage {
  visitType?: VisitType
  businessName: string
  walkerName: string
  dogs: string
  date: string
  startTime: string
  durationMin: number
  startedAt: string | null
  finishedAt: string | null
  notes: string
  report: WalkReport
  photoIds: string[]
}

const REPORT_LABELS: [keyof WalkReport, string][] = [
  ['wee', 'Had a wee'],
  ['poo', 'Had a poo'],
  ['water', 'Drank water'],
  ['treats', 'Had treats'],
  ['fed', 'Had their meal'],
  ['play', 'Had playtime'],
  ['meds', 'Had their medication'],
]

export function ReportPublic({ token }: { token: string }) {
  const { page, error } = usePublic<ReportPage>(`/api/public/report/${token}`)
  if (!page) return <Waiting error={error} />
  const minutes =
    page.startedAt && page.finishedAt
      ? Math.max(1, Math.round((Date.parse(page.finishedAt) - Date.parse(page.startedAt)) / 60_000))
      : page.durationMin
  const ticks = REPORT_LABELS.filter(([id]) => page.report[id])
  return (
    <Shell>
      <header className="screen-header">
        <div>
          <p className="eyebrow">{page.businessName}</p>
          <h1>{page.dogs}</h1>
          <p className="muted">
            {formatDayLabel(page.date)} · {minutes} min {visitWord(page)}
          </p>
        </div>
      </header>
      {page.photoIds.map((id) => (
        <img key={id} className="report-photo" src={photoUrl(id)} alt={`${page.dogs} on their ${visitWord(page)}`} />
      ))}
      {ticks.length ? (
        <section className="detail-block">
          <h3>On this {isDropIn(page) ? 'visit' : 'walk'}</h3>
          <div className="chip-row">
            {ticks.map(([id, label]) => (
              <span key={id} className="chip on">
                {label}
              </span>
            ))}
          </div>
        </section>
      ) : null}
      {page.notes ? (
        <section className="detail-block">
          <h3>{page.walkerName ? `A note from ${page.walkerName}` : 'Notes'}</h3>
          <p className="pre-line">{page.notes}</p>
        </section>
      ) : null}
    </Shell>
  )
}

interface PortalWalk {
  visitType?: VisitType
  id: string
  date: string
  startTime: string
  durationMin: number
}

interface PortalHistory extends PortalWalk {
  price: number
  payment: 'paid' | 'unpaid'
  notes: string
  report: WalkReport
  photoIds: string[]
  startedAt: string | null
  finishedAt: string | null
}

interface PortalPage {
  visitType?: VisitType
  businessName: string
  walkerName: string
  currency: CurrencyCode
  clientName: string
  dogs: string
  dogCards: { name: string; breed: string; age: string }[]
  contactPhone: string
  contactEmail: string
  paymentDetails: string
  paymentLink: string
  owed: number
  walksDone: number
  outNow: { visitType?: VisitType; date: string; startTime: string; startedAt: string } | null
  away?: { from: string; to: string }[]
  walks: PortalWalk[]
  history: PortalHistory[]
  reports: { date: string; token: string }[]
  invoices: { number: string; total: number; dueDate: string; status: 'sent' | 'paid'; token: string }[]
  requests: { id: string; type: 'book' | 'move' | 'cancel'; date: string; startTime: string; walkId?: string }[]
}

function walkMinutes(walk: { durationMin: number; startedAt?: string | null; finishedAt?: string | null }) {
  if (walk.startedAt && walk.finishedAt) {
    return Math.max(1, Math.round((Date.parse(walk.finishedAt) - Date.parse(walk.startedAt)) / 60_000))
  }
  return walk.durationMin
}

const REQUEST_LABEL = { book: 'New visit', move: 'Move to', cancel: 'Cancel' }

export function PortalPublic({ token }: { token: string }) {
  const { page, error, reload } = usePublic<PortalPage>(`/api/public/portal/${token}`)
  const [form, setForm] = useState<{ type: 'book' | 'move'; walkId?: string } | null>(null)
  const [date, setDate] = useState('')
  const [startTime, setStartTime] = useState('09:00')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [photo, setPhoto] = useState('')
  if (!page) return <Waiting error={error} />

  const send = async (body: object) => {
    setBusy(true)
    setMessage('')
    try {
      await request(`/api/public/portal/${token}/request`, { method: 'POST', body: JSON.stringify(body) })
      setForm(null)
      setNote('')
      setMessage(`Sent. ${page.businessName} will confirm, and this page will update.`)
      await reload()
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'That could not be sent. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const openForm = (next: { type: 'book' | 'move'; walkId?: string }, walk?: PortalWalk) => {
    setForm(next)
    setDate(walk?.date ?? toISODate(new Date()))
    setStartTime(walk?.startTime ?? '09:00')
    setMessage('')
  }

  const requestForm = form ? (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault()
        void send({ ...form, date, startTime, note })
      }}
    >
      <label>
        Date
        <input type="date" min={toISODate(new Date())} value={date} onChange={(event) => setDate(event.target.value)} required />
      </label>
      <label>
        Time
        <input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} required />
      </label>
      <label>
        Message (optional)
        <textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button type="submit" className="primary-btn" disabled={busy}>
        Send request
      </button>
      <button type="button" className="text-btn" onClick={() => setForm(null)}>
        Never mind
      </button>
    </form>
  ) : null

  const money = (amount: number) => formatMoney(amount, page.currency)
  const next = page.walks[0]
  const firstName = page.clientName.split(' ')[0] || page.clientName
  const history = page.history ?? []
  const unpaid = history.filter((walk) => walk.payment !== 'paid' && walk.price > 0)
  const contact = [page.contactPhone, page.contactEmail].filter(Boolean)
  const manyDogs = page.dogs.includes('&')
  const coming = page.walks.filter((walk, index) => index < 5 || page.requests.some((item) => item.walkId === walk.id))

  return (
    <Shell>
      <header className="owner-hero">
        <p className="eyebrow">{page.businessName}</p>
        <h1>{page.dogs}</h1>
        <p className="muted">
          Hello {firstName}. Here is how {page.dogs} {manyDogs ? 'are' : 'is'} getting on.
        </p>
        {(page.dogCards ?? []).some((dog) => dog.breed || dog.age) ? (
          <div className="owner-dogs">
            {page.dogCards.map((dog) => (
              <span key={dog.name}>
                {dog.name}
                {dog.breed ? ` · ${dog.breed}` : ''}
                {dog.age ? ` · ${dog.age}` : ''}
              </span>
            ))}
          </div>
        ) : null}
      </header>

      {page.outNow ? (
        <p className="note portal-message">
          <strong>
            {page.dogs} {manyDogs ? 'are' : 'is'} out now.
          </strong>{' '}
          {visitTitle(page.outNow)} started around {formatTime(page.outNow.startTime)}.
        </p>
      ) : null}
      {page.away?.length ? (
        <p className="note portal-message">
          <strong>We are away {page.away.map((item) => formatDateRange(item.from, item.to)).join(', ')}.</strong> Regular
          visits are off on those days.
        </p>
      ) : null}
      {message ? <p className="note portal-message">{message}</p> : null}

      <div className="owner-stats">
        <article>
          <span>Next visit</span>
          <strong>{next ? formatShortDate(next.date) : 'None'}</strong>
          <em>{next ? `${formatTime(next.startTime)}` : 'Not booked'}</em>
        </article>
        <article>
          <span>Walks done</span>
          <strong>{page.walksDone ?? history.length}</strong>
          <em>{page.walksDone === 1 ? 'Finished visit' : 'Finished visits'}</em>
        </article>
        <article className={page.owed ? 'owed-card' : ''}>
          <span>Bill</span>
          <strong>{page.owed ? money(page.owed) : 'Paid up'}</strong>
          <em>{page.owed ? 'Still to pay' : 'Nothing owed'}</em>
        </article>
      </div>

      <div className="section-head">
        <h2>Walks done</h2>
      </div>
      <div className="stack">
        {history.length ? (
          history.map((walk) => {
            const ticks = REPORT_LABELS.filter(([id]) => walk.report[id])
            return (
              <article key={walk.id} className="owner-walk">
                <div className="owner-walk-top">
                  <div>
                    <strong>{formatDayLabel(walk.date)}</strong>
                    <span>
                      {formatTime(walk.startTime)} · {walkMinutes(walk)} min {visitWord(walk)}
                    </span>
                  </div>
                  <em className={walk.payment === 'paid' || walk.price <= 0 ? 'pos' : 'neg'}>
                    {walk.price <= 0 ? 'No charge' : walk.payment === 'paid' ? 'Paid' : money(walk.price)}
                  </em>
                </div>
                {walk.photoIds.length ? (
                  <div className="owner-photos">
                    {walk.photoIds.map((id) => (
                      <button key={id} type="button" onClick={() => setPhoto(id)} aria-label={`Photo from ${formatDayLabel(walk.date)}`}>
                        <img src={photoUrl(id)} alt={`${page.dogs} on ${formatDayLabel(walk.date)}`} />
                      </button>
                    ))}
                  </div>
                ) : null}
                {ticks.length ? (
                  <div className="chip-row">
                    {ticks.map(([id, label]) => (
                      <span key={id} className="chip on">
                        {label}
                      </span>
                    ))}
                  </div>
                ) : null}
                {walk.notes ? (
                  <p className="owner-note">
                    {page.walkerName ? `${page.walkerName}: ` : ''}
                    {walk.notes}
                  </p>
                ) : null}
              </article>
            )
          })
        ) : (
          <p className="muted">Finished walks will show here, with photos when there are some.</p>
        )}
      </div>

      <section className="detail-block">
        <h3>{page.owed ? 'Amount owed' : 'Your bill'}</h3>
        {page.owed ? (
          <>
            <p className="owner-owed">{money(page.owed)}</p>
            <p className="muted">
              {unpaid.length === 1 ? 'One finished visit is still unpaid.' : `${unpaid.length} finished visits are still unpaid.`}
            </p>
            {unpaid.map((walk) => (
              <p key={walk.id} className="split-line">
                <span>
                  {formatShortDate(walk.date)} · {visitTitle(walk)}
                </span>
                <strong>{money(walk.price)}</strong>
              </p>
            ))}
            {page.paymentLink ? (
              <a className="primary-btn wide" href={page.paymentLink} target="_blank" rel="noreferrer">
                Pay now
              </a>
            ) : null}
            {page.paymentDetails ? (
              <>
                <p className="pre-line">{page.paymentDetails}</p>
                <p className="muted">Please use {page.clientName} as the reference.</p>
              </>
            ) : null}
          </>
        ) : (
          <p>You’re all paid up. Thank you.</p>
        )}
      </section>

      <div className="section-head">
        <h2>Coming up</h2>
      </div>
      {form?.type === 'book' ? (
        <section className="detail-block">
          <h3>Request a {visitWord(page)}</h3>
          {requestForm}
        </section>
      ) : (
        <button type="button" className="secondary-btn wide gap-below" onClick={() => openForm({ type: 'book' })}>
          Ask for another {visitWord(page)}
        </button>
      )}

      {page.requests.some((item) => item.type === 'book') ? (
        <div className="stack gap-below">
          {page.requests
            .filter((item) => item.type === 'book')
            .map((item) => (
              <article key={item.id} className="list-card">
                <strong>
                  {formatDayLabel(item.date)}, {formatTime(item.startTime)}
                </strong>
                <span>Asked for a {visitWord(page)}. Waiting for a reply.</span>
              </article>
            ))}
        </div>
      ) : null}

      <div className="stack">
        {page.walks.length ? (
          coming.map((walk) => {
            const waiting = page.requests.find((item) => item.walkId === walk.id)
            return (
              <article key={walk.id} className="list-card">
                <strong>
                  {formatDayLabel(walk.date)}, {formatTime(walk.startTime)}
                </strong>
                <span>
                  {walk.durationMin} min {visitWord(walk)}
                </span>
                {waiting ? (
                  <em className="owed">
                    {REQUEST_LABEL[waiting.type]}
                    {waiting.type === 'move' ? ` ${formatShortDate(waiting.date)}, ${formatTime(waiting.startTime)}` : ''} ·
                    waiting for a reply
                  </em>
                ) : form?.walkId === walk.id ? (
                  requestForm
                ) : (
                  <div className="action-row">
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => openForm({ type: 'move', walkId: walk.id }, walk)}
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Ask to cancel this ${visitWord(walk)}?`)) void send({ type: 'cancel', walkId: walk.id })
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </article>
            )
          })
        ) : (
          <p className="muted">Nothing booked yet.</p>
        )}
        {page.walks.length > coming.length ? (
          <p className="muted">{page.walks.length - coming.length} more visits are booked after these.</p>
        ) : null}
      </div>

      {page.invoices.length ? (
        <>
          <div className="section-head">
            <h2>Invoices</h2>
          </div>
          <div className="stack">
            {page.invoices.map((item) => (
              <a key={item.token} className="ledger-row" href={`/invoice/${item.token}`}>
                <div>
                  <strong>{item.number}</strong>
                  <span>{item.status === 'paid' ? 'Paid' : `Due ${formatShortDate(item.dueDate)}`}</span>
                </div>
                <em className={item.status === 'paid' ? 'pos' : 'neg'}>{money(item.total)}</em>
              </a>
            ))}
          </div>
        </>
      ) : null}

      {contact.length ? (
        <section className="detail-block">
          <h3>Get in touch</h3>
          <p className="muted">Questions about {page.dogs} or the bill?</p>
          <div className="action-row">
            {page.contactPhone ? (
              <a className="secondary-btn" href={`tel:${page.contactPhone.replace(/[^\d+]/g, '')}`}>
                Call
              </a>
            ) : null}
            {page.contactEmail ? (
              <a className="secondary-btn" href={`mailto:${page.contactEmail}`}>
                Email
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      {photo ? (
        <button type="button" className="photo-view" onClick={() => setPhoto('')} aria-label="Close photo">
          <img src={photoUrl(photo)} alt={`${page.dogs} on a visit`} />
        </button>
      ) : null}
    </Shell>
  )
}
