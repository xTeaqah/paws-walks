import { useMemo, useState } from 'react'
import {
  WEEKDAYS,
  addDays,
  formatTime,
  formatWeekRange,
  parseISODate,
  startOfWeek,
  toISODate,
  weekDates,
} from '../lib/dates'
import { getClient } from '../lib/lookup'
import { sortWalks } from '../lib/schedule'
import { useStore } from '../state/store'
import { Icon } from '../components/Icon'
import { WalkCard } from '../components/WalkCard'
import type { Overlay } from '../types'

export function ScheduleScreen({
  onOpen,
}: {
  onOpen: (overlay: Overlay) => void
}) {
  const { data } = useStore()
  const [anchor, setAnchor] = useState(() => new Date())
  const [selected, setSelected] = useState(() => toISODate(new Date()))
  const days = useMemo(() => weekDates(anchor), [anchor])
  const selectedWalks = sortWalks(
    data.walks.filter((walk) => walk.date === selected && walk.status !== 'cancelled'),
  )

  const shiftWeek = (amount: number) => {
    const next = addDays(startOfWeek(anchor), amount * 7)
    setAnchor(next)
    setSelected(toISODate(next))
  }

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <p className="eyebrow">Plan the week</p>
          <h1>Schedule</h1>
        </div>
        <button
          type="button"
          className="primary-btn compact"
          onClick={() => onOpen({ type: 'walk-form', date: selected })}
        >
          Add walk
        </button>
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
              className={iso === selected ? 'day-chip active' : 'day-chip'}
              onClick={() => setSelected(iso)}
            >
              <span>{WEEKDAYS[day.getDay()]}</span>
              <strong>{day.getDate()}</strong>
              <em>{count || '·'}</em>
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

      <div className="stack">
        {selectedWalks.length ? (
          selectedWalks.map((walk) => (
            <WalkCard key={walk.id} walk={walk} onOpen={(item) => onOpen({ type: 'walk', id: item.id })} />
          ))
        ) : (
          <article className="empty-card">
            <h2>No walks this day</h2>
            <p className="muted">Add a one-off visit or a regular weekly slot.</p>
          </article>
        )}
      </div>

      <div className="section-head">
        <h2>Regular walks</h2>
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
                    {client?.name ?? 'Unknown client'} · {item.durationMin} min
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
