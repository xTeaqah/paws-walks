import { useState } from 'react'
import { Sheet } from '../components/Sheet'
import { shareLink } from '../lib/device'
import { addDays, formatShortDate, toISODate } from '../lib/dates'
import { createId } from '../lib/ids'
import { dogNames, getClient, publicLink, smsUrl, walksToInvoice } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { visitWord } from '../lib/visits'
import { useStore } from '../state/store'
import type { Invoice } from '../types'

export function InvoiceFormScreen({
  clientId,
  onClose,
  onCreated,
}: {
  clientId?: string
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const { data, saveRecord } = useStore()
  const billable = data.clients.filter((client) => walksToInvoice(data, client.id).length)
  const [selected, setSelected] = useState(clientId ?? billable[0]?.id ?? '')
  const [skipped, setSkipped] = useState<string[]>([])
  const today = toISODate(new Date())
  const [dueDate, setDueDate] = useState(toISODate(addDays(new Date(), data.settings.invoiceDays)))

  const client = getClient(data, selected)
  const available = walksToInvoice(data, selected)
  const walks = available.filter((walk) => !skipped.includes(walk.id))
  const total = walks.reduce((sum, walk) => sum + walk.price, 0)
  const money = (amount: number) => formatMoney(amount, data.settings.currency)

  const create = () => {
    if (!client || !walks.length) return
    const last = Math.max(0, ...data.invoices.map((item) => Number(item.number.replace(/\D/g, '')) || 0))
    const invoice: Invoice = {
      id: createId('in'),
      number: `INV-${String(last + 1).padStart(3, '0')}`,
      token: crypto.randomUUID(),
      clientId: client.id,
      clientName: client.name,
      issuedDate: today,
      dueDate,
      walkIds: walks.map((walk) => walk.id),
      lines: walks.map((walk) => ({
        date: walk.date,
        description: `${walk.durationMin} min ${visitWord(walk)} · ${dogNames(client)}`,
        amount: walk.price,
      })),
      total,
      status: 'sent',
    }
    saveRecord('invoices', invoice)
    onCreated(invoice.id)
  }

  return (
    <Sheet title="New invoice" onClose={onClose}>
      {!billable.length ? (
        <article className="empty-card">
          <h2>Nothing to invoice</h2>
          <p className="muted">Visits appear here once they are marked done and still unpaid.</p>
        </article>
      ) : (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            create()
          }}
        >
          <label>
            Client
            <select value={selected} onChange={(event) => setSelected(event.target.value)}>
              {!billable.some((item) => item.id === selected) ? <option value={selected}>Choose a client</option> : null}
              {billable.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Payment due
            <input type="date" min={today} value={dueDate} onChange={(event) => setDueDate(event.target.value)} required />
          </label>
          <section className="detail-block">
            <h3>Visits to include</h3>
            <div className="stack">
              {available.map((walk) => (
                <label key={walk.id} className="tick-row">
                  <input
                    type="checkbox"
                    checked={!skipped.includes(walk.id)}
                    onChange={() =>
                      setSkipped((current) =>
                        current.includes(walk.id) ? current.filter((id) => id !== walk.id) : [...current, walk.id],
                      )
                    }
                  />
                  <span>
                    {formatShortDate(walk.date)} · {walk.durationMin} min {visitWord(walk)} · {money(walk.price)}
                  </span>
                </label>
              ))}
              {!available.length ? <p className="muted">This client has nothing left to invoice.</p> : null}
            </div>
          </section>
          {!data.settings.paymentDetails && !data.settings.paymentLink ? (
            <p className="alert">Add your bank details or a payment link in Settings so customers know how to pay.</p>
          ) : null}
          <button type="submit" className="primary-btn" disabled={!walks.length}>
            Create invoice for {money(total)}
          </button>
        </form>
      )}
    </Sheet>
  )
}

export function InvoiceScreen({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, setInvoicePaid, deleteRecord } = useStore()
  const [copied, setCopied] = useState(false)
  const invoice = data.invoices.find((item) => item.id === id)
  if (!invoice) {
    return (
      <Sheet title="Invoice" onClose={onClose}>
        <p>This invoice has been deleted.</p>
      </Sheet>
    )
  }

  const client = getClient(data, invoice.clientId)
  const money = (amount: number) => formatMoney(amount, data.settings.currency)
  const link = publicLink('invoice', invoice.token, data.settings.publicBaseUrl)
  const paid = invoice.status === 'paid'
  const overdue = !paid && invoice.dueDate < toISODate(new Date())
  const message = overdue
    ? `Hi ${invoice.clientName}, a friendly reminder that invoice ${invoice.number} for ${money(invoice.total)} was due on ${formatShortDate(invoice.dueDate)}.`
    : `Hi ${invoice.clientName}, here is invoice ${invoice.number} for ${money(invoice.total)}, due ${formatShortDate(invoice.dueDate)}.`

  return (
    <Sheet title={invoice.number} onClose={onClose}>
      <article className="hero-card">
        <p className="eyebrow">{paid ? 'Paid' : overdue ? 'Overdue' : 'Waiting for payment'}</p>
        <h2>{money(invoice.total)}</h2>
        <p>{invoice.clientName}</p>
        <p className="muted">
          Sent {formatShortDate(invoice.issuedDate)} · due {formatShortDate(invoice.dueDate)}
        </p>
        <div className="action-row">
          <button
            type="button"
            className={paid ? 'secondary-btn' : 'primary-btn'}
            onClick={async () => setCopied((await shareLink(`Invoice ${invoice.number}`, message, link)) === 'copied')}
          >
            {copied ? 'Link copied' : overdue ? 'Send reminder' : 'Share invoice'}
          </button>
          {client?.phone && !paid ? (
            <a className="secondary-btn" href={smsUrl(client.phone, `${message} ${link}`)}>
              Text it
            </a>
          ) : null}
        </div>
      </article>

      <section className="detail-block">
        <h3>Visits</h3>
        {invoice.lines.map((line, index) => (
          <p key={index} className="split-line">
            <span>
              {formatShortDate(line.date)} · {line.description}
            </span>
            <strong>{money(line.amount)}</strong>
          </p>
        ))}
      </section>

      <div className="stack">
        <a className="secondary-btn" href={link} target="_blank" rel="noreferrer">
          See what the customer sees
        </a>
        <button
          type="button"
          className={paid ? 'secondary-btn' : 'primary-btn'}
          onClick={() => setInvoicePaid(invoice.id, !paid)}
        >
          {paid ? 'Mark as not paid' : 'Mark as paid'}
        </button>
        <button
          type="button"
          className="danger-btn"
          onClick={() => {
            if (confirm(`Delete ${invoice.number}? Its link will stop working and the visits can be invoiced again.`)) {
              deleteRecord('invoices', invoice.id)
              onClose()
            }
          }}
        >
          Delete invoice
        </button>
      </div>
    </Sheet>
  )
}
