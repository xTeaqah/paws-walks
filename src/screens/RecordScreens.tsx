import { useState } from 'react'
import { Sheet } from '../components/Sheet'
import { shareFile } from '../lib/device'
import { formatShortDate, toISODate } from '../lib/dates'
import { createId } from '../lib/ids'
import { getClient } from '../lib/lookup'
import { formatMoney } from '../lib/money'
import { tipTotal } from '../lib/tips'
import { isDropIn, isMeet, tipFrom, whoFor } from '../lib/visits'
import { useStore } from '../state/store'
import type { AppData, Incident, MileageEntry } from '../types'

export function MileageFormScreen({ id, onClose }: { id?: string; onClose: () => void }) {
  const { data, saveRecord, deleteRecord } = useStore()
  const existing = data.mileage.find((item) => item.id === id)
  const [entry, setEntry] = useState<MileageEntry>(
    existing ?? { id: createId('mi'), date: toISODate(new Date()), miles: 0, note: '' },
  )
  return (
    <Sheet title={existing ? 'Edit mileage' : 'Add mileage'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (entry.miles <= 0) return
          saveRecord('mileage', entry)
          onClose()
        }}
      >
        <label>
          Miles driven for work
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.1"
            value={entry.miles || ''}
            onChange={(event) => setEntry({ ...entry, miles: Number(event.target.value) })}
          />
        </label>
        <label>
          Date
          <input type="date" value={entry.date} onChange={(event) => setEntry({ ...entry, date: event.target.value })} required />
        </label>
        <label>
          Journey
          <input
            value={entry.note}
            onChange={(event) => setEntry({ ...entry, note: event.target.value })}
            placeholder="Morning round"
          />
        </label>
        <p className="muted">
          Worth {formatMoney(entry.miles * data.settings.mileageRate, data.settings.currency)} at your rate of{' '}
          {data.settings.mileageRate} per mile.
        </p>
        <button type="submit" className="primary-btn">
          Save mileage
        </button>
        {existing ? (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              deleteRecord('mileage', existing.id)
              onClose()
            }}
          >
            Delete mileage
          </button>
        ) : null}
      </form>
    </Sheet>
  )
}

export function IncidentFormScreen({
  id,
  clientId,
  onClose,
}: {
  id?: string
  clientId?: string
  onClose: () => void
}) {
  const { data, saveRecord, deleteRecord } = useStore()
  const existing = data.incidents.find((item) => item.id === id)
  const [incident, setIncident] = useState<Incident>(
    existing ?? {
      id: createId('ic'),
      clientId: clientId ?? data.clients[0]?.id ?? '',
      date: toISODate(new Date()),
      description: '',
      action: '',
    },
  )
  return (
    <Sheet title={existing ? 'Incident' : 'Report incident'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          saveRecord('incidents', incident)
          onClose()
        }}
      >
        <p className="muted">
          {getClient(data, incident.clientId)?.name ?? 'Client'} · kept privately in your records, never shown to customers.
        </p>
        <label>
          Date
          <input
            type="date"
            value={incident.date}
            onChange={(event) => setIncident({ ...incident, date: event.target.value })}
            required
          />
        </label>
        <label>
          What happened
          <textarea
            value={incident.description}
            onChange={(event) => setIncident({ ...incident, description: event.target.value })}
            required
          />
        </label>
        <label>
          What you did about it
          <textarea
            value={incident.action}
            onChange={(event) => setIncident({ ...incident, action: event.target.value })}
            placeholder="Called the owner, went to the vet"
          />
        </label>
        <button type="submit" className="primary-btn">
          Save incident
        </button>
        {existing ? (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              if (confirm('Delete this incident record?')) {
                deleteRecord('incidents', existing.id)
                onClose()
              }
            }}
          >
            Delete incident
          </button>
        ) : null}
      </form>
    </Sheet>
  )
}

interface Period {
  label: string
  from: string
  to: string
}

function periods(today: string): Period[] {
  const year = Number(today.slice(0, 4))
  const taxStart = today >= `${year}-04-06` ? year : year - 1
  const tax = (start: number): Period => ({
    label: `UK tax year ${start}/${String(start + 1).slice(2)}`,
    from: `${start}-04-06`,
    to: `${start + 1}-04-05`,
  })
  const calendar = (value: number): Period => ({
    label: `Calendar year ${value}`,
    from: `${value}-01-01`,
    to: `${value}-12-31`,
  })
  return [tax(taxStart), tax(taxStart - 1), calendar(year), calendar(year - 1)]
}

function summarise(data: AppData, { from, to }: Period) {
  const within = (item: { date: string }) => item.date >= from && item.date <= to
  const walks = data.walks.filter((walk) => walk.status === 'completed' && walk.payment === 'paid' && within(walk))
  const expenses = data.expenses.filter(within)
  const mileage = data.mileage.filter(within)
  const income = walks.reduce((sum, walk) => sum + walk.price, 0)
  const spent = expenses.reduce((sum, expense) => sum + expense.amount, 0)
  const tips = data.tips.filter(within)
  const miles = mileage.reduce((sum, entry) => sum + entry.miles, 0)
  return { walks, expenses, mileage, tips, tipped: tipTotal(tips), income, spent, miles, allowance: miles * data.settings.mileageRate }
}

/** Quotes a cell, and stops spreadsheets running text that looks like a formula. */
function cell(value: string | number): string {
  const text = typeof value === 'number' ? String(Math.round(value * 100) / 100) : value.replace(/^([=+\-@\t\r])/, "'$1")
  return `"${text.replace(/"/g, '""')}"`
}

function toCsv(data: AppData, period: Period): string {
  const { walks, expenses, mileage, tips } = summarise(data, period)
  const rows: (string | number)[][] = [
    ...walks.map((walk) => [walk.date, 'Income', whoFor(data, walk)?.name ?? 'Walk', isMeet(walk) ? 'Meet and greet' : isDropIn(walk) ? 'Drop-in visit' : 'Dog walking', walk.price, '', '', '']),
    ...tips.map((tip) => [tip.date, 'Income', tipFrom(data, tip), 'Tip', tip.amount, '', '', '']),
    ...expenses.map((item) => [item.date, 'Expense', item.note || item.category, item.category, '', item.amount, '', '']),
    ...mileage.map((item) => [item.date, 'Mileage', item.note, 'Travel', '', '', item.miles, item.miles * data.settings.mileageRate]),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  const header = ['Date', 'Type', 'Description', 'Category', 'Income', 'Expense', 'Miles', 'Mileage allowance']
  // The leading mark makes Excel read £ signs and accents correctly.
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}`
}

export function ExportScreen({ onClose }: { onClose: () => void }) {
  const { data } = useStore()
  const options = periods(toISODate(new Date()))
  const [index, setIndex] = useState(0)
  const period = options[index]
  const summary = summarise(data, period)
  const money = (amount: number) => formatMoney(amount, data.settings.currency)

  return (
    <Sheet title="Tax export" onClose={onClose}>
      <div className="form">
        <label>
          Period
          <select value={index} onChange={(event) => setIndex(Number(event.target.value))}>
            {options.map((option, position) => (
              <option key={option.label} value={position}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <section className="detail-block">
          <h3>
            {formatShortDate(period.from)} {period.from.slice(0, 4)} to {formatShortDate(period.to)} {period.to.slice(0, 4)}
          </h3>
          <p className="split-line">
            <span>Paid visits</span>
            <strong>{money(summary.income)}</strong>
          </p>
          <p className="split-line">
            <span>Tips</span>
            <strong>{money(summary.tipped)}</strong>
          </p>
          <p className="split-line">
            <span>Expenses</span>
            <strong>{money(summary.spent)}</strong>
          </p>
          <p className="split-line">
            <span>Mileage ({Math.round(summary.miles * 10) / 10} miles)</span>
            <strong>{money(summary.allowance)}</strong>
          </p>
        </section>
        <button
          type="button"
          className="primary-btn"
          onClick={() =>
            void shareFile(
              new File([toCsv(data, period)], `wags-and-walks-${period.from}-to-${period.to}.csv`, { type: 'text/csv' }),
            )
          }
        >
          Export spreadsheet
        </button>
        <p className="muted">
          Income is listed by the date of the visit, not the date it was paid. If you claim mileage, do not also claim fuel
          for the same journeys. Check with your accountant if you are unsure.
        </p>
      </div>
    </Sheet>
  )
}
