import type { AdDay } from './api'
import type { Expense } from '../types'

export const AD_NOTE = 'Facebook and Instagram ads'

const pennies = (amount: number): number => Math.round(amount * 100) / 100

/** Totals for the days inside a period. Weekdays (0 is Sunday) narrow it, and none means every day. */
export function adTotals(days: AdDay[], from: string, to: string, weekdays: number[] = []) {
  const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()
  const chosen = days.filter(
    (day) => day.date >= from && day.date <= to && (!weekdays.length || weekdays.includes(weekdayOf(day.date))),
  )
  const add = (pick: (day: AdDay) => number) => pennies(chosen.reduce((sum, day) => sum + pick(day), 0))
  return {
    spend: add((day) => day.spend),
    impressions: add((day) => day.impressions),
    clicks: add((day) => day.clicks),
    leads: add((day) => day.leads),
  }
}

/**
 * One expense per day of ad spend. The id is the date, so the same day is never added twice.
 * A day the walker has edited by hand is left alone.
 */
export function adExpenses(days: AdDay[], expenses: Expense[]): Expense[] {
  const changes: Expense[] = []
  for (const day of days) {
    if (day.spend <= 0) continue
    const id = `ad-${day.date}`
    const existing = expenses.find((item) => item.id === id)
    if (existing && existing.note !== AD_NOTE) continue
    if (existing && existing.amount === day.spend && existing.date === day.date) continue
    changes.push({ id, date: day.date, amount: day.spend, category: 'Advertising', note: AD_NOTE })
  }
  return changes
}
