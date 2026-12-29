import { useMemo, useState } from 'react'
import { addDays, formatShortDate, monthKey, startOfWeek, toISODate } from '../lib/dates'
import { getClient } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { sortWalks } from '../lib/schedule'
import { visitWord } from '../lib/visits'
import { useStore } from '../state/store'
import type { Overlay } from '../types'

type Range = 'week' | 'month'

export function FinanceScreen({
  onOpen,
}: {
  onOpen: (overlay: Overlay) => void
}) {
  const { data, saveWalk } = useStore()
  const [range, setRange] = useState<Range>('week')
  const today = toISODate(new Date())
  const weekStartDate = startOfWeek(new Date())
  const weekStart = toISODate(weekStartDate)
  const weekEnd = toISODate(addDays(weekStartDate, 6))
  const currentMonth = monthKey(today)

  const inRange = (date: string) =>
    range === 'week' ? date >= weekStart && date <= weekEnd : monthKey(date) === currentMonth

  const completed = data.walks.filter((walk) => walk.status === 'completed' && inRange(walk.date))
  const collected = completed
    .filter((walk) => walk.payment === 'paid')
    .reduce((sum, walk) => sum + walk.price, 0)
  const unpaidWalks = sortWalks(
    data.walks.filter((walk) => walk.status === 'completed' && walk.payment === 'unpaid'),
  )
  const outstanding = unpaidWalks.reduce((sum, walk) => sum + walk.price, 0)
  const expenses = data.expenses.filter((expense) => inRange(expense.date))
  const spent = expenses.reduce((sum, expense) => sum + expense.amount, 0)
  const invoices = [...data.invoices]
    .filter((invoice) => invoice.status === 'sent' || inRange(invoice.issuedDate))
    .sort((a, b) => b.number.localeCompare(a.number, undefined, { numeric: true }))
  const mileage = data.mileage.filter((entry) => inRange(entry.date)).sort((a, b) => b.date.localeCompare(a.date))
  const expected = data.walks
    .filter((walk) => walk.status === 'scheduled' && inRange(walk.date))
    .reduce((sum, walk) => sum + walk.price, 0)

  const ledger = useMemo(() => {
    const income = completed.map((walk) => ({
      id: walk.id,
      date: walk.date,
      label: getClient(data, walk.clientId)?.name ?? 'Walk',
      amount: walk.price,
      kind: `${walk.payment === 'paid' ? 'Paid' : 'Unpaid'} ${visitWord(walk)}`,
    }))
    const costs = expenses.map((expense) => ({
      id: expense.id,
      date: expense.date,
      label: expense.note || expense.category,
      amount: -expense.amount,
      kind: expense.category,
    }))
    return [...income, ...costs].sort((a, b) => b.date.localeCompare(a.date))
  }, [completed, data, expenses])

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <p className="eyebrow">Income and costs</p>
          <h1>Money</h1>
        </div>
        <button type="button" className="primary-btn compact" onClick={() => onOpen({ type: 'expense-form' })}>
          Expense
        </button>
      </header>

      <div className="segmented">
        <button type="button" className={range === 'week' ? 'active' : ''} onClick={() => setRange('week')}>
          This week
        </button>
        <button type="button" className={range === 'month' ? 'active' : ''} onClick={() => setRange('month')}>
          This month
        </button>
      </div>

      <div className="stat-row finance">
        <article className="stat-card">
          <span>Collected</span>
          <strong>{formatMoney(collected, data.settings.currency)}</strong>
        </article>
        <article className="stat-card">
          <span>Spent</span>
          <strong>{formatMoney(spent, data.settings.currency)}</strong>
        </article>
        <article className="stat-card">
          <span>Profit</span>
          <strong>{formatMoney(collected - spent, data.settings.currency)}</strong>
        </article>
      </div>

      <article className="hero-card slim">
        <p>
          Outstanding <strong>{formatMoney(outstanding, data.settings.currency)}</strong>
        </p>
        <p className="muted">Still booked: {formatMoney(expected, data.settings.currency)}</p>
      </article>

      <div className="section-head">
        <h2>Invoices</h2>
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'invoice-form' })}>
          New
        </button>
      </div>
      <div className="stack">
        {invoices.length ? (
          invoices.map((invoice) => (
            <button
              key={invoice.id}
              type="button"
              className="ledger-row"
              onClick={() => onOpen({ type: 'invoice', id: invoice.id })}
            >
              <div>
                <strong>{invoice.clientName}</strong>
                <span>
                  {invoice.number} ·{' '}
                  {invoice.status === 'paid'
                    ? 'Paid'
                    : `${invoice.dueDate < today ? 'Overdue since' : 'Due'} ${formatShortDate(invoice.dueDate)}`}
                </span>
              </div>
              <em className={invoice.status === 'paid' ? 'pos' : 'neg'}>
                {formatMoney(invoice.total, data.settings.currency)}
              </em>
            </button>
          ))
        ) : (
          <p className="muted">Turn finished visits into an invoice you can send as a link.</p>
        )}
      </div>

      <div className="section-head">
        <h2>Mileage and tax</h2>
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'mileage-form' })}>
          Add
        </button>
      </div>
      <div className="stack">
        {mileage.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="ledger-row"
            onClick={() => onOpen({ type: 'mileage-form', id: entry.id })}
          >
            <div>
              <strong>{entry.miles} miles</strong>
              <span>
                {formatShortDate(entry.date)}
                {entry.note ? ` · ${entry.note}` : ''}
              </span>
            </div>
          </button>
        ))}
        <button type="button" className="secondary-btn" onClick={() => onOpen({ type: 'export' })}>
          Export for tax
        </button>
      </div>

      <div className="section-head">
        <h2>Unpaid visits</h2>
      </div>
      <div className="stack">
        {unpaidWalks.length ? (
          unpaidWalks.map((walk) => (
            <article key={walk.id} className="list-card static">
              <div>
                <strong>{getClient(data, walk.clientId)?.name ?? 'Walk'}</strong>
                <span>
                  {formatShortDate(walk.date)} {visitWord(walk)} · {formatMoney(walk.price, data.settings.currency)}
                </span>
              </div>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => saveWalk({ ...walk, payment: 'paid' })}
              >
                Mark paid
              </button>
            </article>
          ))
        ) : (
          <p className="muted">Everyone is paid up.</p>
        )}
      </div>

      <div className="section-head">
        <h2>Ledger</h2>
      </div>
      <div className="stack">
        {ledger.length ? (
          ledger.map((entry) => (
            <article key={entry.id} className="ledger-row">
              <div>
                <strong>{entry.label}</strong>
                <span>
                  {formatShortDate(entry.date)} · {entry.kind}
                </span>
              </div>
              <em className={entry.amount < 0 ? 'neg' : 'pos'}>
                {formatMoney(entry.amount, data.settings.currency)}
              </em>
            </article>
          ))
        ) : (
          <p className="muted">No money movement in this range yet.</p>
        )}
      </div>
    </section>
  )
}
