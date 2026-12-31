import type { AppData, Walk } from '../types'

export type Span = 'week' | 'month' | 'year'

/** ISO dates, first and last included. */
export interface DateRange {
  from: string
  to: string
}

const pennies = (amount: number): number => Math.round(amount * 100) / 100
const sum = <T>(items: T[], value: (item: T) => number): number =>
  pennies(items.reduce((total, item) => total + value(item), 0))

// Midday UTC, so clock changes can never move a date.
const noon = (iso: string): Date => new Date(`${iso}T12:00:00Z`)
export const weekdayOf = (iso: string): number => noon(iso).getUTCDay()

export function shiftDays(iso: string, amount: number): string {
  const day = noon(iso)
  day.setUTCDate(day.getUTCDate() + amount)
  return day.toISOString().slice(0, 10)
}

function shiftMonths(iso: string, amount: number): string {
  const day = noon(`${iso.slice(0, 7)}-01`)
  day.setUTCMonth(day.getUTCMonth() + amount)
  return day.toISOString().slice(0, 10)
}

/** The whole week (from Monday), month or year around a date. */
export function spanRange(span: Span, date: string): DateRange {
  if (span === 'week') {
    const from = shiftDays(date, -((weekdayOf(date) + 6) % 7))
    return { from, to: shiftDays(from, 6) }
  }
  if (span === 'month') return { from: `${date.slice(0, 7)}-01`, to: shiftDays(shiftMonths(date, 1), -1) }
  return { from: `${date.slice(0, 4)}-01-01`, to: `${date.slice(0, 4)}-12-31` }
}

export function stepSpan(span: Span, from: string, amount: number): string {
  return span === 'week' ? shiftDays(from, amount * 7) : shiftMonths(from, amount * (span === 'month' ? 1 : 12))
}

/** The period before. While a period is still running, only its days up to the same point count. */
export function previousRange(span: Span, range: DateRange, today: string): DateRange & { partial: boolean } {
  const before = spanRange(span, stepSpan(span, range.from, -1))
  if (today < range.from || today >= range.to) return { ...before, partial: false }
  const samePoint =
    span === 'week'
      ? shiftDays(today, -7)
      : span === 'month'
        ? `${before.from.slice(0, 8)}${today.slice(8)}`
        : `${before.from.slice(0, 4)}${today.slice(4)}`
  return { from: before.from, to: samePoint < before.to ? samePoint : before.to, partial: true }
}

export interface CustomerTotal {
  key: string
  name: string
  earned: number
  visits: number
}

export interface Stats {
  /** Finished visits, paid or not, plus tips. */
  earned: number
  collected: number
  unpaid: number
  tips: number
  spent: number
  /** Collected less spent, the same as on the Money page. */
  profit: number
  visits: number
  walks: number
  dropIns: number
  meets: number
  minutes: number
  miles: number
  averagePrice: number
  customers: CustomerTotal[]
}

/** Everything that happened in a period. Weekdays (0 is Sunday) narrow it down, and none means every day. */
export function statsFor(data: AppData, range: DateRange, weekdays: number[] = []): Stats {
  const within = (item: { date: string }) =>
    item.date >= range.from &&
    item.date <= range.to &&
    (!weekdays.length || weekdays.includes(weekdayOf(item.date)))

  const done = data.walks.filter((walk) => walk.status === 'completed' && within(walk))
  const priced = done.filter((walk) => walk.price > 0)
  const tipList = data.tips.filter(within)
  const tips = sum(tipList, (tip) => tip.amount)
  const paid = sum(priced.filter((walk) => walk.payment === 'paid'), (walk) => walk.price)
  const unpaid = sum(priced.filter((walk) => walk.payment === 'unpaid'), (walk) => walk.price)
  const spent = sum(data.expenses.filter(within), (expense) => expense.amount)
  const countOf = (type: Walk['visitType']) => done.filter((walk) => walk.visitType === type).length

  const names = new Map(data.clients.map((client) => [client.id, client.name]))
  const walksById = new Map(data.walks.map((walk) => [walk.id, walk]))
  const customers = new Map<string, CustomerTotal>()
  const add = (clientId: string | undefined, guest: string | undefined, earned: number, visits: number) => {
    const name = guest ?? names.get(clientId ?? '')
    if (!name) return
    const key = guest === undefined ? `client:${clientId}` : `guest:${guest.toLowerCase()}`
    const total = customers.get(key) ?? { key, name, earned: 0, visits: 0 }
    customers.set(key, { ...total, earned: pennies(total.earned + earned), visits: total.visits + visits })
  }
  for (const walk of done) add(walk.clientId, walk.guest?.name, walk.price, 1)
  for (const tip of tipList) {
    const walk = walksById.get(tip.walkId ?? '')
    add(walk?.clientId ?? tip.clientId, walk?.guest?.name, tip.amount, 0)
  }

  return {
    earned: pennies(paid + unpaid + tips),
    collected: pennies(paid + tips),
    unpaid,
    tips,
    spent,
    profit: pennies(paid + tips - spent),
    visits: done.length,
    walks: countOf(undefined),
    dropIns: countOf('dropin'),
    meets: countOf('meet'),
    minutes: sum(done, (walk) => walk.durationMin),
    miles: sum(data.mileage.filter(within), (entry) => entry.miles),
    averagePrice: priced.length ? pennies((paid + unpaid) / priced.length) : 0,
    customers: [...customers.values()].sort((a, b) => b.earned - a.earned || b.visits - a.visits),
  }
}

/** The last day worth counting. Today is left out until a visit is finished, so it does not look like a bad day. */
export function lastFullDay(data: AppData, today: string): string {
  return data.walks.some((walk) => walk.status === 'completed' && walk.date === today) ? today : shiftDays(today, -1)
}

/** How many of each weekday have happened so far, leaving out days before the first finished visit. */
export function weekdayCounts(data: AppData, range: DateRange, today: string): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0]
  const first = data.walks.reduce(
    (earliest, walk) => (walk.status === 'completed' && walk.date < earliest ? walk.date : earliest),
    today,
  )
  const last = range.to < today ? range.to : today
  for (let day = first > range.from ? first : range.from; day <= last; day = shiftDays(day, 1)) {
    counts[weekdayOf(day)] += 1
  }
  return counts
}

/** Splits a month into weeks, or a year into months. */
export function partsOf(span: 'month' | 'year', range: DateRange): DateRange[] {
  const parts: DateRange[] = []
  let from = range.from
  while (from <= range.to) {
    const { to } = spanRange(span === 'month' ? 'week' : 'month', from)
    parts.push({ from, to: to < range.to ? to : range.to })
    from = shiftDays(to, 1)
  }
  return parts
}
