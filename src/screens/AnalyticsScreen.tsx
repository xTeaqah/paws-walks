import { useState } from 'react'
import { AdResults } from '../components/AdResults'
import { Icon } from '../components/Icon'
import { WEEKDAYS, WEEKDAYS_LONG, formatDateRange, formatWeekRange, parseISODate, toISODate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import {
  lastFullDay,
  partsOf,
  previousRange,
  shiftDays,
  spanRange,
  statsFor,
  stepSpan,
  weekdayCounts,
  type Span,
  type Stats,
} from '../lib/stats'
import { useStore } from '../state/store'

type Metric = 'earned' | 'visits' | 'tips'

const SPANS: { id: Span; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
]
const METRICS: { id: Metric; label: string }[] = [
  { id: 'earned', label: 'Earned' },
  { id: 'visits', label: 'Visits' },
  { id: 'tips', label: 'Tips' },
]
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]
const CUSTOMERS_SHOWN = 5

const visitCount = (count: number): string => `${count} ${count === 1 ? 'visit' : 'visits'}`

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  if (!hours) return `${rest} min`
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`
}

function Bars({ rows }: { rows: { key: string; label: string; value: number; text: string; note?: string }[] }) {
  const highest = Math.max(...rows.map((row) => row.value), 0)
  return (
    <div className="bars">
      {rows.map((row) => (
        <div key={row.key} className="bar-row">
          <p className="split-line">
            <span>{row.label}</span>
            <strong>{row.text}</strong>
          </p>
          <div className="bar-track" aria-hidden="true">
            <div style={{ width: `${highest ? (row.value / highest) * 100 : 0}%` }} />
          </div>
          {row.note ? <p className="muted">{row.note}</p> : null}
        </div>
      ))}
    </div>
  )
}

export function AnalyticsScreen({ onOpenAds }: { onOpenAds: () => void }) {
  const { data } = useStore()
  const today = toISODate(new Date())
  const [span, setSpan] = useState<Span>('week')
  const [anchor, setAnchor] = useState(today)
  const [days, setDays] = useState<number[]>([])
  const [metric, setMetric] = useState<Metric>('earned')
  const [firstDay, setFirstDay] = useState(today)
  const [secondDay, setSecondDay] = useState(() => shiftDays(today, -7))

  const money = (amount: number) => formatMoney(amount, data.settings.currency)
  const show = (value: number) => (metric === 'visits' ? visitCount(value) : money(value))

  const range = spanRange(span, anchor)
  const isCurrent = range.from <= today && today <= range.to
  const stats = statsFor(data, range, days)
  const lastDay = lastFullDay(data, today)
  // On the first day of a period there is no earlier day to stop at, so that day counts.
  const before = previousRange(span, range, isCurrent && lastDay < range.from ? range.from : lastDay)
  const earlier = statsFor(data, before, days)
  const canCompare = earlier.visits > 0 || earlier.earned > 0
  const beforeLabel = before.partial
    ? `the same part of last ${span}`
    : isCurrent
      ? `last ${span}`
      : `the ${span} before`

  const change = (now: number, then: number, format: (value: number) => string) => {
    if (!canCompare) return null
    if (now === then) return <em className="change">Same</em>
    return (
      <em className={`change ${now > then ? 'pos' : 'neg'}`}>
        {now > then ? 'Up' : 'Down'} {format(Math.abs(Math.round((now - then) * 100) / 100))}
      </em>
    )
  }

  const title =
    span === 'week'
      ? formatWeekRange(parseISODate(range.from))
      : span === 'month'
        ? parseISODate(range.from).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
        : range.from.slice(0, 4)

  const counts = weekdayCounts(data, range, lastDay)
  const shownDays = MONDAY_FIRST.filter((day) => !days.length || days.includes(day))
  const dayRows = shownDays.map((day) => {
    const value = statsFor(data, range, [day])[metric]
    const average = counts[day] > 1 ? Math.round((value / counts[day]) * 10) / 10 : 0
    return {
      key: String(day),
      label: WEEKDAYS_LONG[day],
      value,
      text: show(value),
      note: average ? `About ${metric === 'visits' ? average : money(average)} each ${WEEKDAYS_LONG[day]}` : undefined,
    }
  })

  const partRows =
    span === 'week'
      ? []
      : partsOf(span, range)
          .filter((part) => part.from <= today)
          .map((part) => {
            const value = statsFor(data, part, days)[metric]
            return {
              key: part.from,
              label:
                span === 'month'
                  ? formatDateRange(part.from, part.to)
                  : parseISODate(part.from).toLocaleDateString(undefined, { month: 'long' }),
              value,
              text: show(value),
            }
          })

  const first = firstDay ? statsFor(data, { from: firstDay, to: firstDay }) : null
  const second = secondDay ? statsFor(data, { from: secondDay, to: secondDay }) : null
  const compared: { label: string; value: (item: Stats) => string }[] = [
    { label: 'Earned', value: (item) => money(item.earned) },
    { label: 'Tips', value: (item) => money(item.tips) },
    { label: 'Visits', value: (item) => String(item.visits) },
    { label: 'Time', value: (item) => formatMinutes(item.minutes) },
    { label: 'Spent', value: (item) => money(item.spent) },
  ]
  const shortDay = (iso: string) =>
    parseISODate(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

  const details: [string, string][] = [
    ['Collected', money(stats.collected)],
    ['Still unpaid', money(stats.unpaid)],
    ['Spent', money(stats.spent)],
    ['Profit (collected less spent)', money(stats.profit)],
    ['Walks', String(stats.walks)],
    ['Drop-ins', String(stats.dropIns)],
    ['Meet and greets', String(stats.meets)],
    ['Average price', stats.averagePrice ? money(stats.averagePrice) : 'None yet'],
    ['Booked time', formatMinutes(stats.minutes)],
    ['Miles', String(Math.round(stats.miles * 10) / 10)],
  ]

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <p className="eyebrow">How it is going</p>
          <h1>Analytics</h1>
        </div>
      </header>

      <div className="segmented three" role="group" aria-label="Period">
        {SPANS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={span === item.id ? 'active' : ''}
            aria-pressed={span === item.id}
            onClick={() => {
              setSpan(item.id)
              setAnchor(today)
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="week-toolbar">
        <button
          type="button"
          className="icon-btn"
          aria-label={`Previous ${span}`}
          onClick={() => setAnchor(stepSpan(span, range.from, -1))}
        >
          <Icon name="back" size={22} />
        </button>
        <strong>{title}</strong>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Next ${span}`}
          disabled={range.to >= today}
          onClick={() => setAnchor(stepSpan(span, range.from, 1))}
        >
          <Icon name="forward" size={22} />
        </button>
      </div>

      <div className="day-filter" role="group" aria-label="Days of the week">
        {MONDAY_FIRST.map((day) => (
          <button
            key={day}
            type="button"
            className="chip"
            aria-label={WEEKDAYS_LONG[day]}
            aria-pressed={days.includes(day)}
            onClick={() =>
              setDays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day]))
            }
          >
            {WEEKDAYS[day]}
          </button>
        ))}
      </div>
      <p className="muted filter-note">
        {days.length ? (
          <>
            Only {MONDAY_FIRST.filter((day) => days.includes(day)).map((day) => `${WEEKDAYS_LONG[day]}s`).join(', ')}.{' '}
            <button type="button" className="text-btn" onClick={() => setDays([])}>
              Show every day
            </button>
          </>
        ) : (
          'Every day. Tap days to see only those.'
        )}
      </p>

      <div className="stat-row">
        <article className="stat-card">
          <span>Earned</span>
          <strong>{money(stats.earned)}</strong>
          {change(stats.earned, earlier.earned, money)}
        </article>
        <article className="stat-card">
          <span>Visits done</span>
          <strong>{stats.visits}</strong>
          {change(stats.visits, earlier.visits, String)}
        </article>
        <article className="stat-card">
          <span>Tips</span>
          <strong>{money(stats.tips)}</strong>
          {change(stats.tips, earlier.tips, money)}
        </article>
      </div>
      <p className="muted">
        {canCompare ? `Compared with ${beforeLabel}.` : `There is nothing from ${beforeLabel} to compare with yet.`}
      </p>

      <div className="section-head">
        <h2>Compare days of the week</h2>
      </div>
      <div className="segmented three" role="group" aria-label="What to compare">
        {METRICS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={metric === item.id ? 'active' : ''}
            aria-pressed={metric === item.id}
            onClick={() => setMetric(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <section className="detail-block">
        <Bars rows={dayRows} />
      </section>

      {partRows.length ? (
        <>
          <div className="section-head">
            <h2>{span === 'month' ? 'Week by week' : 'Month by month'}</h2>
          </div>
          <section className="detail-block">
            <Bars rows={partRows} />
          </section>
        </>
      ) : null}

      <div className="section-head">
        <h2>Compare two dates</h2>
      </div>
      <section className="detail-block">
        <div className="form date-pair">
          <label>
            First day
            <input type="date" value={firstDay} onChange={(event) => setFirstDay(event.target.value)} />
          </label>
          <label>
            Second day
            <input type="date" value={secondDay} onChange={(event) => setSecondDay(event.target.value)} />
          </label>
        </div>
        {first && second ? (
          <table className="compare-table">
            <thead>
              <tr>
                <td />
                <th scope="col">{shortDay(firstDay)}</th>
                <th scope="col">{shortDay(secondDay)}</th>
              </tr>
            </thead>
            <tbody>
              {compared.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td>{row.value(first)}</td>
                  <td>{row.value(second)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">Choose both days to compare them.</p>
        )}
      </section>

      <div className="section-head">
        <h2>Everything else</h2>
      </div>
      <section className="detail-block">
        <div className="stack">
          {details.map(([label, value]) => (
            <p key={label} className="split-line">
              <span>{label}</span>
              <strong>{value}</strong>
            </p>
          ))}
        </div>
      </section>

      <div className="section-head">
        <h2>Adverts</h2>
      </div>
      <AdResults from={range.from} to={range.to < today ? range.to : today} weekdays={days} currency={data.settings.currency} />
      <button type="button" className="secondary-btn wide gap-below" onClick={onOpenAds}>
        Open ads
      </button>

      <div className="section-head">
        <h2>Top customers</h2>
      </div>
      <div className="stack">
        {stats.customers.length ? (
          stats.customers.slice(0, CUSTOMERS_SHOWN).map((customer) => (
            <article key={customer.key} className="ledger-row">
              <div>
                <strong>{customer.name}</strong>
                <span>{visitCount(customer.visits)}</span>
              </div>
              <em className="pos">{money(customer.earned)}</em>
            </article>
          ))
        ) : (
          <p className="muted">Customers appear here once visits are marked done.</p>
        )}
      </div>
    </section>
  )
}
