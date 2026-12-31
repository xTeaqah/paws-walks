import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lastFullDay, partsOf, previousRange, spanRange, statsFor, stepSpan, weekdayCounts } from '../src/lib/stats.ts'

const walk = (id, date, extra) => ({ id, clientId: 'c1', date, durationMin: 30, price: 15, status: 'completed', payment: 'paid', ...extra })
// 28 December 2026 is a Monday.
const data = {
  clients: [{ id: 'c1', name: 'Maya' }],
  walks: [
    walk('a', '2026-12-21'),
    walk('b', '2026-12-28'),
    walk('c', '2026-12-29', { payment: 'unpaid', price: 20.1, visitType: 'dropin' }),
    walk('d', '2026-12-29', { clientId: '', guest: { name: 'Sam' }, price: 0, visitType: 'meet' }),
    walk('e', '2026-12-30', { status: 'scheduled' }),
    walk('f', '2026-12-28', { status: 'cancelled' }),
  ],
  tips: [{ id: 'tip_b', walkId: 'b', clientId: 'c1', date: '2026-12-28', amount: 5.2 }],
  expenses: [{ id: 'x', date: '2026-12-29', amount: 4 }],
  mileage: [{ id: 'm', date: '2026-12-28', miles: 3.5 }],
}
const week = spanRange('week', '2026-12-30')

test('periods start and end on the right days', () => {
  assert.deepEqual(week, { from: '2026-12-28', to: '2027-01-03' })
  assert.deepEqual(spanRange('week', '2027-01-03'), week)
  assert.deepEqual(spanRange('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' })
  assert.equal(stepSpan('month', '2027-01-01', -1), '2026-12-01')
  assert.equal(stepSpan('year', '2027-01-01', -1), '2026-01-01')
})

test('a running period is compared with the same point before it', () => {
  assert.deepEqual(previousRange('week', week, '2026-12-30'), { from: '2026-12-21', to: '2026-12-23', partial: true })
  assert.deepEqual(previousRange('week', week, '2027-02-01'), { from: '2026-12-21', to: '2026-12-27', partial: false })
  const march = spanRange('month', '2027-03-30')
  assert.deepEqual(previousRange('month', march, '2027-03-30'), { from: '2027-02-01', to: '2027-02-28', partial: true })
  assert.equal(previousRange('year', spanRange('year', '2027-06-05'), '2027-06-05').to, '2026-06-05')
})

test('only finished visits count, and money adds up', () => {
  const stats = statsFor(data, week)
  assert.equal(stats.earned, 40.3)
  assert.equal(stats.collected, 20.2)
  assert.equal(stats.unpaid, 20.1)
  assert.equal(stats.profit, 16.2)
  assert.deepEqual([stats.visits, stats.walks, stats.dropIns, stats.meets], [3, 1, 1, 1])
  assert.equal(stats.minutes, 90)
  assert.equal(stats.averagePrice, 17.55)
  assert.deepEqual(stats.customers.map((item) => [item.name, item.earned, item.visits]), [['Maya', 40.3, 2], ['Sam', 0, 1]])
})

test('weekdays narrow everything down', () => {
  const mondays = statsFor(data, week, [1])
  assert.deepEqual([mondays.earned, mondays.visits, mondays.spent, mondays.miles], [20.2, 1, 0, 3.5])
  assert.equal(statsFor(data, week, [1, 2]).visits, 3)
  const byDay = [0, 1, 2, 3, 4, 5, 6].map((day) => statsFor(data, week, [day]).visits)
  assert.deepEqual(byDay, [0, 1, 2, 0, 0, 0, 0])
})

test('averages leave out days before the first visit and days to come', () => {
  assert.deepEqual(weekdayCounts(data, spanRange('month', '2026-12-30'), '2026-12-29'), [1, 2, 2, 1, 1, 1, 1])
})

test('today only counts once a visit is finished', () => {
  assert.equal(lastFullDay(data, '2026-12-29'), '2026-12-29')
  assert.equal(lastFullDay(data, '2026-12-30'), '2026-12-29')
})

test('the parts of a month or year cover it once', () => {
  const weeks = partsOf('month', spanRange('month', '2026-12-01'))
  assert.deepEqual(weeks[0], { from: '2026-12-01', to: '2026-12-06' })
  assert.deepEqual(weeks.at(-1), { from: '2026-12-28', to: '2026-12-31' })
  assert.equal(weeks.length, 5)
  assert.equal(partsOf('year', spanRange('year', '2026-12-01')).length, 12)
})
