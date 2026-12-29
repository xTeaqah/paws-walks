import type { AppData, Holiday, Walk } from '../types'

const MAX_DAYS = 730

const covers = (holiday: Holiday, clientId: string, date: string): boolean =>
  holiday.from <= date && date <= holiday.to && (!holiday.clientId || holiday.clientId === clientId)

/** The holiday that keeps this client from being walked on this day, if there is one. */
export function holidayFor(holidays: Holiday[], clientId: string, date: string): Holiday | undefined {
  return holidays.find((holiday) => covers(holiday, clientId, date))
}

/** Takes regular walks off holiday days. One-off walks stay, because someone booked those on purpose. */
export function withoutHolidayWalks(walks: Walk[], holidays: Holiday[]): Walk[] {
  if (!holidays.length) return walks
  const kept = walks.filter(
    (walk) =>
      !walk.recurringId ||
      walk.status !== 'scheduled' ||
      walk.startedAt ||
      !holidayFor(holidays, walk.clientId, walk.date),
  )
  return kept.length === walks.length ? walks : kept
}

/** What a holiday does to the schedule, for showing before it is saved. */
export function holidayEffect(data: AppData, holiday: Holiday): { regular: number; oneOffs: Walk[] } {
  const settled = new Set(
    data.walks
      .filter((walk) => walk.recurringId && (walk.status !== 'scheduled' || walk.startedAt))
      .map((walk) => `${walk.recurringId}:${walk.date}`),
  )
  let regular = 0
  const day = new Date(`${holiday.from}T12:00:00Z`)
  for (let i = 0; i < MAX_DAYS; i += 1) {
    const date = Number.isNaN(day.getTime()) ? '' : day.toISOString().slice(0, 10)
    if (!date || date > holiday.to) break
    for (const item of data.recurring) {
      if (item.weekday !== day.getUTCDay() || !covers(holiday, item.clientId, date)) continue
      if (!settled.has(`${item.id}:${date}`)) regular += 1
    }
    day.setUTCDate(day.getUTCDate() + 1)
  }
  const oneOffs = data.walks.filter(
    (walk) => !walk.recurringId && walk.status === 'scheduled' && covers(holiday, walk.clientId, walk.date),
  )
  return { regular, oneOffs }
}
