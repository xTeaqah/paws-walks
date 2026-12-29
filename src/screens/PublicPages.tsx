import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { request } from '../lib/api'
import { photoUrl } from '../lib/device'
import { formatDateRange, formatDayLabel, formatShortDate, formatTime, toISODate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { isDropIn, visitWord } from '../lib/visits'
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

interface PortalPage {
  visitType?: VisitType
  businessName: string
  currency: CurrencyCode
  clientName: string
  dogs: string
  away?: { from: string; to: string }[]
  walks: PortalWalk[]
  reports: { date: string; token: string }[]
  invoices: { number: string; total: number; dueDate: string; status: 'sent' | 'paid'; token: string }[]
  requests: { id: string; type: 'book' | 'move' | 'cancel'; date: string; startTime: string; walkId?: string }[]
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

  return (
    <Shell>
      <header className="screen-header">
        <div>
          <p className="eyebrow">{page.businessName}</p>
          <h1>{page.dogs}</h1>
          <p className="muted">Visits for {page.clientName}</p>
        </div>
      </header>
      {page.away?.length ? (
        <p className="note portal-message">
          <strong>We are away {page.away.map((item) => formatDateRange(item.from, item.to)).join(', ')}.</strong> Regular
          visits are off on those days.
        </p>
      ) : null}
      {message ? <p className="note portal-message">{message}</p> : null}

      {form?.type === 'book' ? (
        <section className="detail-block">
          <h3>Request a {visitWord(page)}</h3>
          {requestForm}
        </section>
      ) : (
        <button type="button" className="primary-btn wide" onClick={() => openForm({ type: 'book' })}>
          Request a {visitWord(page)}
        </button>
      )}

      {page.requests.some((item) => item.type === 'book') ? (
        <>
          <div className="section-head">
            <h2>Waiting for a reply</h2>
          </div>
          <div className="stack">
            {page.requests
              .filter((item) => item.type === 'book')
              .map((item) => (
                <article key={item.id} className="list-card">
                  <strong>
                    {formatDayLabel(item.date)}, {formatTime(item.startTime)}
                  </strong>
                  <span>Requested {visitWord(page)}</span>
                </article>
              ))}
          </div>
        </>
      ) : null}

      <div className="section-head">
        <h2>Coming up</h2>
      </div>
      <div className="stack">
        {page.walks.length ? (
          page.walks.map((walk) => {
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
                <em className={item.status === 'paid' ? 'pos' : 'neg'}>{formatMoney(item.total, page.currency)}</em>
              </a>
            ))}
          </div>
        </>
      ) : null}

      {page.reports.length ? (
        <>
          <div className="section-head">
            <h2>Visit reports</h2>
          </div>
          <div className="stack">
            {page.reports.map((item) => (
              <a key={item.token} className="ledger-row" href={`/report/${item.token}`}>
                <strong>{formatDayLabel(item.date)}</strong>
                <span>Open</span>
              </a>
            ))}
          </div>
        </>
      ) : null}
    </Shell>
  )
}
