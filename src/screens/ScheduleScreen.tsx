import { useMemo } from 'react'
import {
  WEEKDAYS,
  addDays,
  formatDateRange,
  formatTime,
  formatWeekRange,
  parseISODate,
  startOfWeek,
  toISODate,
  weekDates,
} from '../lib/dates'
import { getClient } from '../lib/lookup'
import { sortWalks } from '../lib/schedule'
import { isDropIn } from '../lib/visits'
import { useStore } from '../state/store'
import { Icon } from '../components/Icon'
import { WalkCard } from '../components/WalkCard'
import type { Holiday, Overlay } from '../types'

export function ScheduleScreen({
  selected,
  onSelect,
  onOpen,
}: {
  selected: string
  onSelect: (day: string) => void
  onOpen: (overlay: Overlay) => void
}) {
  const { data } = useStore()
  const anchor = useMemo(() => parseISODate(selected), [selected])
  const days = useMemo(() => weekDates(anchor), [anchor])
  const selectedWalks = sortWalks(
    data.walks.filter((walk) => walk.date === selected && walk.status !== 'cancelled'),
  )

  const today = toISODate(new Date())
  const byDate = [...data.holidays].sort((a, b) => a.from.localeCompare(b.from))
  const selectedHolidays = byDate.filter((item) => item.from <= selected && selected <= item.to)
  const upcomingHolidays = byDate.filter((item) => item.to >= today)
  const isMyDayOff = (iso: string) => data.holidays.some((item) => !item.clientId && item.from <= iso && iso <= item.to)

  const holidayCard = (item: Holiday) => (
    <button
      key={item.id}
      type="button"
      className="list-card holiday-card"
      onClick={() => onOpen({ type: 'holiday-form', id: item.id })}
    >
      <strong>{item.clientId ? `${getClient(data, item.clientId)?.name ?? 'Client'} away` : 'Your holiday'}</strong>
      <span>
        {formatDateRange(item.from, item.to)}
        {item.note ? ` · ${item.note}` : ''}
      </span>
    </button>
  )

  const shiftWeek = (amount: number) => {
    onSelect(toISODate(addDays(startOfWeek(anchor), amount * 7)))
  }

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <p className="eyebrow">Plan the week</p>
          <h1>Schedule</h1>
        </div>
      </header>

      <div className="week-toolbar">
        <button type="button" className="icon-btn" onClick={() => shiftWeek(-1)} aria-label="Previous week">
          <Icon name="back" size={22} />
        </button>
        <strong>{formatWeekRange(anchor)}</strong>
        <button type="button" className="icon-btn" onClick={() => shiftWeek(1)} aria-label="Next week">
          <Icon name="forward" size={22} />
        </button>
      </div>

      <div className="week-strip">
        {days.map((day) => {
          const iso = toISODate(day)
          const count = data.walks.filter((walk) => walk.date === iso && walk.status !== 'cancelled').length
          return (
            <button
              key={iso}
              type="button"
              className={`day-chip${isMyDayOff(iso) ? ' away' : ''}${iso === selected ? ' active' : ''}`}
              onClick={() => onSelect(iso)}
            >
              <span>{WEEKDAYS[day.getDay()]}</span>
              <strong>{day.getDate()}</strong>
              <em>{isMyDayOff(iso) ? (count ? `Off · ${count}` : 'Off') : count || '·'}</em>
            </button>
          )
        })}
      </div>

      <div className="section-head">
        <h2>
          {parseISODate(selected).toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'short',
            day: 'numeric',
          })}
        </h2>
      </div>

      <div className="action-row add-row">
        <button type="button" className="primary-btn" onClick={() => onOpen({ type: 'walk-form', date: selected })}>
          One-time walk
        </button>
        <button
          type="button"
          className="secondary-btn"
          onClick={() => onOpen({ type: 'walk-form', date: selected, meet: true })}
        >
          Meet and greet
        </button>
      </div>

      <div className="stack">
        {selectedHolidays.map(holidayCard)}
        {selectedWalks.length ? (
          selectedWalks.map((walk) => (
            <WalkCard key={walk.id} walk={walk} onOpen={(item) => onOpen({ type: 'walk', id: item.id })} />
          ))
        ) : isMyDayOff(selected) ? null : (
          <article className="empty-card">
            <h2>Nothing booked this day</h2>
            <p className="muted">Add a one-time walk or a meet and greet above, or a regular visit below.</p>
          </article>
        )}
      </div>

      <div className="section-head">
        <h2>Holidays</h2>
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'holiday-form', date: selected })}>
          Add
        </button>
      </div>
      <div className="stack">
        {upcomingHolidays.length ? (
          upcomingHolidays.map(holidayCard)
        ) : (
          <p className="muted">Add your time off, or when a customer is away.</p>
        )}
      </div>

      <div className="section-head">
        <h2>Regular visits</h2>
        <button type="button" className="text-btn" onClick={() => onOpen({ type: 'recurring-form' })}>
          Add
        </button>
      </div>
      <div className="stack">
        {data.recurring.length ? (
          data.recurring
            .slice()
            .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
            .map((item) => {
              const client = getClient(data, item.clientId)
              return (
                <button
                  key={item.id}
                  type="button"
                  className="list-card"
                  onClick={() => onOpen({ type: 'recurring-form', id: item.id })}
                >
                  <strong>
                    {WEEKDAYS[item.weekday]} · {formatTime(item.startTime)}
                  </strong>
                  <span>
                    {client?.name ?? 'Unknown client'} · {item.durationMin} min{isDropIn(item) ? ' drop-in' : ''}
                  </span>
                </button>
              )
            })
        ) : (
          <p className="muted">No weekly regulars yet.</p>
        )}
      </div>
    </section>
  )
}
