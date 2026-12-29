import { addDays, toISODate } from './dates'
import type { AppData, RecurringWalk, Walk } from '../types'

export function ensureRecurringWalks(data: AppData, from: Date, to: Date): AppData {
  const existing = new Set(
    data.walks
      .filter((walk) => walk.recurringId)
      .map((walk) => `${walk.recurringId}:${walk.date}`),
  )
  const nextWalks = [...data.walks]
  const cursor = new Date(from)
  cursor.setHours(0, 0, 0, 0)
  const end = new Date(to)
  end.setHours(0, 0, 0, 0)

  while (cursor <= end) {
    const iso = toISODate(cursor)
    for (const item of data.recurring) {
      if (item.weekday !== cursor.getDay()) continue
      const key = `${item.id}:${iso}`
      if (existing.has(key)) continue
      nextWalks.push(walkFromRecurring(item, iso))
      existing.add(key)
    }
    cursor.setDate(cursor.getDate() + 1)
  }

  if (nextWalks.length === data.walks.length) return data
  return { ...data, walks: nextWalks }
}

export function walkFromRecurring(item: RecurringWalk, date: string): Walk {
  return {
    id: `wk_${item.id}_${date}`,
    clientId: item.clientId,
    date,
    startTime: item.startTime,
    durationMin: item.durationMin,
    price: item.price,
    status: 'scheduled',
    payment: 'unpaid',
    notes: '',
    recurringId: item.id,
  }
}

export function defaultHorizon(today = new Date()): { from: Date; to: Date } {
  return {
    from: addDays(today, -14),
    to: addDays(today, 28),
  }
}

export function sortWalks(walks: Walk[]): Walk[] {
  return [...walks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    return a.startTime.localeCompare(b.startTime)
  })
}
